import fs from "fs";
import os from "os";
import path from "path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "../src/lib/db";
import type { HcpJob } from "../src/lib/hcp";
import { listFeaturedProjects } from "../src/lib/jobs";
import { approveHighConfidence, choosePair, runVisionBackfill } from "../src/lib/pairing";
import { updateSettings } from "../src/lib/settings";
import { ingestHcpJob } from "../src/lib/sync";
import { estimateVisionCostUsd, parseJobVisionReply, VISION_ENDPOINT } from "../src/lib/vision";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-vision-"));

async function jpeg(color: string, width = 80, height = 60): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: color } }).jpeg().toBuffer();
}

function job(id: string, files: { url: string }[]): HcpJob {
  return {
    id,
    description: "Roof wash",
    work_status: "completed",
    work_timestamps: { completed_at: "2026-08-15T16:00:00.000Z" },
    address: { city: "Warwick", state: "RI", zip: "02889" },
    job_fields: { job_type: { name: "Washing" } },
    tags: ["Roof Wash"],
    attachments: files.map((file, index) => ({
      id: `${id}_${index}`,
      file_name: `photo-${index}.jpg`,
      url: file.url,
      file_type: "image/jpeg",
    })),
  };
}

describe("vision before/after pairing", () => {
  const originalFetch = globalThis.fetch;

  beforeAll(() => {
    process.env.DATA_DIR = dir;
    process.env.DISABLE_AUTO_SEED = "1";
    process.env.PIN_SALT = "vision-test-salt";
    delete process.env.XAI_API_KEY;
    delete process.env.XAI_VISION_MODEL;
    closeDb();
    updateSettings({ autoPublish: false });
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
    delete process.env.XAI_API_KEY;
    closeDb();
  });

  it("prices a 7-photo grok-4.7 job from published token rates", () => {
    expect(estimateVisionCostUsd(7)).toBeCloseTo(0.007384, 6);
  });

  it("keeps a flagged plate when a box is present and drops a face", () => {
    const choice = choosePair(
      [
        { label: "before", flags: ["face"], boxes: [] },
        { label: "before", flags: [], boxes: [] },
        { label: "after", flags: ["license_plate"], boxes: [{ flag: "license_plate" }] },
        { label: "after", flags: ["house_number"], boxes: [] },
      ],
      { beforeIndex: 1, afterIndex: 4, heroIndex: 4, confidence: 0.9, reason: "front" },
    );
    expect(choice).toMatchObject({ beforeIndex: 1, afterIndex: 2, heroIndex: 2 });
    expect(choice && choice.confidence).toBeLessThanOrEqual(0.55);
  });

  it("reads a batched vision reply", () => {
    const parsed = parseJobVisionReply(
      '{"photos":[{"index":1,"label":"during","flags":["face"],"boxes":[],"note":"crew"}],"pair":{"beforeIndex":1,"afterIndex":2,"heroIndex":2,"confidence":0.2,"reason":"same wall"}}',
      2,
    );
    expect(parsed?.photos[0]).toMatchObject({ label: "during", flags: ["face"] });
    expect(parsed?.pair?.afterIndex).toBe(2);
  });

  it("sends one low-detail batch, builds composites, and publishes only after staff approve", async () => {
    const before = await jpeg("#5b4636", 1400, 1000);
    const after = await jpeg("#d7efe4", 1400, 1000);
    const face = await jpeg("#e7c1a8", 1400, 1000);
    const files = new Map<string, Buffer>([
      ["https://files.example/before", before],
      ["https://files.example/after", after],
      ["https://files.example/face", face],
    ]);
    process.env.XAI_API_KEY = "test-key";
    const calls: { url: string; body: { model: string; messages: { content: { type: string; image_url?: { url: string; detail?: string } }[] }[] } }[] = [];
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      const body = JSON.parse(String(init?.body));
      calls.push({ url, body });
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  photos: [
                    { index: 1, label: "before", flags: [], boxes: [], note: "stained shingles" },
                    {
                      index: 2,
                      label: "after",
                      flags: ["license_plate"],
                      boxes: [{ flag: "license_plate", x: 0.7, y: 0.72, w: 0.15, h: 0.08 }],
                      note: "clean shingles, same slope",
                    },
                    { index: 3, label: "other", flags: ["face"], boxes: [], note: "person only" },
                  ],
                  pair: { beforeIndex: 1, afterIndex: 2, heroIndex: 2, confidence: 0.91, reason: "same front slope" },
                }),
              },
            },
          ],
          usage: { prompt_tokens: 1600, completion_tokens: 220 },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };

    const saved = await ingestHcpJob(
      job("job_vision", [
        { url: "https://files.example/before" },
        { url: "https://files.example/after" },
        { url: "https://files.example/face" },
      ]),
      { download: async (url) => ({ body: files.get(url) || before, contentType: "image/jpeg" }) },
    );
    expect(saved.photosSaved).toBe(3);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(VISION_ENDPOINT);
    expect(calls[0].body.model).toBe("grok-4.7");
    const images = calls[0].body.messages[0].content.filter((part) => part.type === "image_url");
    expect(images).toHaveLength(3);
    expect(images.every((part) => part.image_url?.detail === "low" && part.image_url.url.startsWith("data:image/jpeg;base64,"))).toBe(true);
    const sent = Buffer.from(images[0].image_url!.url.split(",")[1], "base64");
    const sentMeta = await sharp(sent).metadata();
    expect(sentMeta.width).toBeLessThanOrEqual(1024);
    expect(sentMeta.height).toBeLessThanOrEqual(1024);

    const row = getDb().prepare(`SELECT * FROM jobs WHERE hcp_job_id = 'job_vision'`).get() as {
      id: string;
      status: string;
      pair_confidence: number;
      pair_reason: string;
      vision_model: string;
      curated: number;
    };
    expect(row.status).toBe("draft");
    expect(row.curated).toBe(0);
    expect(row.pair_confidence).toBe(0.91);
    expect(row.pair_reason).toBe("same front slope");
    expect(row.vision_model).toBe("grok-4.7");
    const sources = getDb()
      .prepare(`SELECT suggested_role, role_confirmed, vision_label FROM photos WHERE job_id = ? AND COALESCE(asset_kind, '') = '' ORDER BY sort_order`)
      .all(row.id) as { suggested_role: string; role_confirmed: number; vision_label: string }[];
    expect(sources.map((photo) => photo.vision_label)).toEqual(["before", "after", "other"]);
    expect(sources.every((photo) => photo.role_confirmed === 0)).toBe(true);
    const side = getDb().prepare(`SELECT storage_key, width, height FROM photos WHERE job_id = ? AND asset_kind = 'before_after'`).get(row.id) as {
      storage_key: string;
      width: number;
      height: number;
    };
    const social = getDb().prepare(`SELECT width, height FROM photos WHERE job_id = ? AND asset_kind = 'social'`).get(row.id) as {
      width: number;
      height: number;
    };
    expect(side).toMatchObject({ width: 1600, height: 800 });
    expect(social).toMatchObject({ width: 1080, height: 1080 });
    const meta = await sharp(fs.readFileSync(path.join(dir, "uploads", side.storage_key))).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.width).toBe(1600);
    expect(listFeaturedProjects({ base: "https://jobs.example", service: "roof-wash" })).toEqual([]);

    const low = await jpeg("#88aa88");
    const lowAfter = await jpeg("#224433");
    delete process.env.XAI_API_KEY;
    await ingestHcpJob(job("job_low", [{ url: "https://files.example/low-a" }, { url: "https://files.example/low-b" }]), {
      download: async (url) => ({ body: url.endsWith("low-a") ? low : lowAfter, contentType: "image/jpeg" }),
    });
    const lowRow = getDb().prepare(`SELECT id, pair_confidence, vision_model, status FROM jobs WHERE hcp_job_id = 'job_low'`).get() as {
      id: string;
      pair_confidence: number;
      vision_model: string;
      status: string;
    };
    expect(lowRow.vision_model).toBe("heuristic");
    expect(lowRow.pair_confidence).toBe(0.45);
    expect(lowRow.status).toBe("draft");
    expect(
      getDb().prepare(`SELECT COUNT(*) AS c FROM photos WHERE job_id = ? AND asset_kind = 'before_after'`).get(lowRow.id),
    ).toMatchObject({ c: 1 });

    const approved = await approveHighConfidence();
    expect(approved.approved).toBe(1);
    const published = listFeaturedProjects({ base: "https://jobs.example", service: "roof-wash" });
    expect(published).toHaveLength(1);
    expect(published[0].beforeAfterImage).toMatchObject({ width: 1600, height: 800 });
    expect(published[0].socialImage).toMatchObject({ width: 1080, height: 1080 });
    expect(published[0].beforeAfterImage?.url).toMatch(/^https:\/\/jobs\.example\/api\/media\//);
    expect(published.map((item) => item.id)).not.toContain(lowRow.id);
  });

  it("resumes a rate-limited backfill without repeating a finished job", async () => {
    const one = await jpeg("#111111");
    const two = await jpeg("#eeeeee");
    delete process.env.XAI_API_KEY;
    await ingestHcpJob(job("job_backfill", [{ url: "https://files.example/bf" }]), {
      download: async () => ({ body: one, contentType: "image/jpeg" }),
    });
    getDb().prepare(`UPDATE jobs SET vision_status = '' WHERE hcp_job_id = 'job_backfill'`).run();
    await ingestHcpJob(job("job_backfill_2", [{ url: "https://files.example/bf2" }]), {
      download: async () => ({ body: two, contentType: "image/jpeg" }),
    });
    getDb().prepare(`UPDATE jobs SET vision_status = '' WHERE hcp_job_id = 'job_backfill_2'`).run();
    const first = await runVisionBackfill({ limit: 1, delayMs: 0 });
    expect(first.jobsSeen).toBe(1);
    expect(first.remaining).toBeGreaterThanOrEqual(1);
    const second = await runVisionBackfill({ limit: 1, delayMs: 0 });
    expect(second.jobsSeen).toBe(1);
    const third = await runVisionBackfill({ limit: 1, delayMs: 0 });
    expect(third.jobsSeen).toBe(0);
  });
});
