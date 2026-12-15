import fs from "fs";
import os from "os";
import path from "path";
import sharp from "sharp";
import { afterAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "../src/lib/db";
import {
  MAX_DOWNLOAD_BYTES,
  PHOTO_MAX_EDGE,
  _setFreeBytesForTests,
  compressImageFile,
  dropDraftsBeyondLimit,
  waitForDisk,
} from "../src/lib/disk";
import { bufferHasExif } from "../src/lib/exif";
import { downloadAttachmentFile, type HcpJob } from "../src/lib/hcp";
import { selectStoryPhotos } from "../src/lib/pairing";
import { ingestHcpJob, mostRecentCompleted, syncJobLimit } from "../src/lib/sync";
import { estimateSyncVisionCost } from "../src/lib/vision";

async function noisyJpeg(width: number, height: number): Promise<Buffer> {
  const raw = Buffer.alloc(width * height * 3);
  for (let i = 0; i < raw.length; i += 1) raw[i] = (i * 31) % 256;
  return sharp(raw, { raw: { width, height, channels: 3 } }).jpeg({ quality: 95 }).toBuffer();
}

describe("photo disk limits", () => {
  const originalFetch = globalThis.fetch;

  afterAll(() => {
    _setFreeBytesForTests(null);
    globalThis.fetch = originalFetch;
    closeDb();
  });

  it("stores a progressive JPEG no wider than 1600px", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-compress-"));
    const input = path.join(dir, "in.jpg");
    const output = path.join(dir, "out.jpg");
    fs.writeFileSync(input, await noisyJpeg(1800, 1200));
    const saved = await compressImageFile(input, output);
    expect(saved.width).toBeLessThanOrEqual(PHOTO_MAX_EDGE);
    expect(saved.height).toBeLessThanOrEqual(PHOTO_MAX_EDGE);
    expect(saved.bytes).toBeLessThan(fs.statSync(input).size);
    const meta = await sharp(output).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.isProgressive).toBe(true);
    expect(bufferHasExif(fs.readFileSync(output))).toBe(false);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("skips a download advertised over 40 MB", async () => {
    globalThis.fetch = async () =>
      new Response(new Uint8Array(), {
        status: 200,
        headers: { "content-length": String(MAX_DOWNLOAD_BYTES + 1), "content-type": "image/jpeg" },
      });
    expect(await downloadAttachmentFile("https://files.example/huge.jpg")).toBeNull();
  });

  it("recompresses oversized photos in place and leaves a second pass alone", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-recover-"));
    process.env.DATA_DIR = dir;
    process.env.DISABLE_AUTO_SEED = "1";
    closeDb();
    const photos = path.join(dir, "uploads", "photos");
    fs.mkdirSync(photos, { recursive: true });
    const target = path.join(photos, "big.jpg");
    fs.writeFileSync(target, await noisyJpeg(2000, 1400));
    const before = fs.statSync(target).size;
    await waitForDisk();
    const after = fs.statSync(target).size;
    expect(after).toBeLessThan(before);
    const meta = await sharp(target).metadata();
    expect(meta.width).toBeLessThanOrEqual(PHOTO_MAX_EDGE);
    const marked = fs.statSync(target).mtimeMs;
    await waitForDisk();
    expect(fs.statSync(target).mtimeMs).toBe(marked);
  });

  it("deletes temps and composite files when free space is under 20 MB, and keeps the source photo", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-emergency-"));
    process.env.DATA_DIR = dir;
    process.env.DISABLE_AUTO_SEED = "1";
    closeDb();
    const now = new Date().toISOString();
    getDb()
      .prepare(
        `INSERT INTO jobs (id, title, town, town_slug, state, zip, slug, created_at, updated_at)
         VALUES ('j1', 'Roof', 'Warwick', 'warwick', 'RI', '02889', 'roof-j1', ?, ?)`,
      )
      .run(now, now);
    const photos = path.join(dir, "uploads", "photos");
    fs.mkdirSync(photos, { recursive: true });
    fs.writeFileSync(path.join(photos, "source.jpg"), await noisyJpeg(32, 32));
    fs.writeFileSync(path.join(photos, "comp.jpg"), await noisyJpeg(32, 32));
    fs.writeFileSync(path.join(photos, "partial.tmp"), Buffer.from("temp"));
    getDb()
      .prepare(
        `INSERT INTO photos (
          id, job_id, storage_key, is_cover, role, sort_order, width, height, alt, asset_kind, created_at
        ) VALUES ('c1', 'j1', 'photos/comp.jpg', 0, 'general', 0, 32, 32, '', 'before_after', ?)`,
      )
      .run(now);
    _setFreeBytesForTests(() => 10 * 1024 * 1024);
    try {
      await waitForDisk();
    } finally {
      _setFreeBytesForTests(null);
    }
    expect(fs.existsSync(path.join(photos, "source.jpg"))).toBe(true);
    expect(fs.existsSync(path.join(photos, "comp.jpg"))).toBe(false);
    expect(fs.existsSync(path.join(photos, "partial.tmp"))).toBe(false);
    const row = getDb().prepare(`SELECT id FROM photos WHERE id = 'c1'`).get() as { id: string };
    expect(row.id).toBe("c1");
  });

  it("pauses downloads under 1 GB free and caps a job at the budget", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-cap-"));
    process.env.DATA_DIR = dir;
    process.env.DISABLE_AUTO_SEED = "1";
    closeDb();
    const jpeg = await noisyJpeg(40, 30);
    const job = {
      id: "job_cap",
      description: "Roof wash",
      work_status: "completed",
      work_timestamps: { completed_at: "2026-08-01T15:00:00.000Z" },
      address: { city: "Warwick", state: "RI", zip: "02889" },
      job_fields: { job_type: { name: "Washing" } },
      tags: ["Roof Wash"],
      attachments: [
        { id: "a", url: "https://files.example/a.jpg", file_type: "image/jpeg" },
        { id: "b", url: "https://files.example/b.jpg", file_type: "image/jpeg" },
      ],
    };
    _setFreeBytesForTests(() => 1024);
    try {
      const paused = await ingestHcpJob(job, { download: async () => ({ body: jpeg, contentType: "image/jpeg" }) });
      expect(paused.photosSaved).toBe(0);
    } finally {
      _setFreeBytesForTests(null);
    }
    const capped = await ingestHcpJob(
      { ...job, id: "job_cap_2", attachments: job.attachments },
      {
        download: async () => ({ body: jpeg, contentType: "image/jpeg" }),
        budget: { limit: 1, saved: 0, paused: false },
      },
    );
    expect(capped.photosSaved).toBe(1);
  });

  it("keeps the 500 most recent completed jobs and only a matched before/after set", () => {
    expect(syncJobLimit()).toBe(500);
    const jobs = [1, 2, 3].map(
      (day) =>
        ({
          id: `job_${day}`,
          work_timestamps: { completed_at: `2026-01-0${day}T00:00:00.000Z` },
        }) as HcpJob,
    );
    expect(mostRecentCompleted(jobs, 2).map((job) => job.id)).toEqual(["job_3", "job_2"]);
    expect(estimateSyncVisionCost(500, 12)).toBeCloseTo(4.97, 2);
    const photos = [
      { label: "before" as const, flags: [], boxes: [] },
      { label: "after" as const, flags: [], boxes: [] },
      { label: "before" as const, flags: [], boxes: [] },
      { label: "after" as const, flags: [], boxes: [] },
      { label: "other" as const, flags: ["face"], boxes: [] },
    ];
    expect(selectStoryPhotos(photos, { beforeIndex: 1, afterIndex: 2, heroIndex: 2, confidence: 0.9, reason: "front" }, 4)).toHaveLength(4);
    expect(selectStoryPhotos(photos, { beforeIndex: 1, afterIndex: 2, heroIndex: 2, confidence: 0.9, reason: "front" }, 2)).toEqual([0, 1]);
    expect(selectStoryPhotos([{ label: "before", flags: [], boxes: [] }], null, 4)).toEqual([]);
  });

  it("deletes draft jobs outside the recent limit and leaves published jobs", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-keep-"));
    process.env.DATA_DIR = dir;
    process.env.DISABLE_AUTO_SEED = "1";
    closeDb();
    const now = new Date().toISOString();
    const insert = getDb().prepare(
      `INSERT INTO jobs (id, title, town, town_slug, state, zip, slug, status, completed_at, created_at, updated_at)
       VALUES (?, ?, 'Warwick', 'warwick', 'RI', '02889', ?, ?, ?, ?, ?)`,
    );
    insert.run("old-draft", "Old", "old-draft", "draft", "2020-01-01T00:00:00.000Z", now, now);
    insert.run("new-draft", "New", "new-draft", "draft", "2026-06-01T00:00:00.000Z", now, now);
    insert.run("published-old", "Live", "published-old", "published", "2019-01-01T00:00:00.000Z", now, now);
    const photos = path.join(dir, "uploads", "photos");
    fs.mkdirSync(photos, { recursive: true });
    fs.writeFileSync(path.join(photos, "old.jpg"), Buffer.from("old-photo"));
    getDb()
      .prepare(
        `INSERT INTO photos (id, job_id, storage_key, is_cover, role, sort_order, alt, created_at)
         VALUES ('p-old', 'old-draft', 'photos/old.jpg', 0, 'general', 0, '', ?)`,
      )
      .run(now);
    expect(dropDraftsBeyondLimit(1)).toBe(1);
    expect(getDb().prepare(`SELECT id FROM jobs WHERE id = 'old-draft'`).get()).toBeUndefined();
    expect(fs.existsSync(path.join(photos, "old.jpg"))).toBe(false);
    expect(getDb().prepare(`SELECT id FROM jobs WHERE id = 'new-draft'`).get()).toBeTruthy();
    expect(getDb().prepare(`SELECT id FROM jobs WHERE id = 'published-old'`).get()).toBeTruthy();
  });
});
