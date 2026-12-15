import fs from "fs";
import os from "os";
import path from "path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "../src/lib/db";
import type { HcpClient, HcpJob } from "../src/lib/hcp";
import { listJobPins, recordJobPin } from "../src/lib/job-pins";
import { backfillPinPreviews, pairAccepted } from "../src/lib/pin-previews";
import { GET as geocode } from "../src/app/api/public/geocode/route";
import { locateVisitor } from "../src/lib/visitor-geocode";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-preview-"));

const job: HcpJob = {
  id: "preview_job",
  description: "Gutter clean",
  work_status: "completed",
  work_timestamps: { completed_at: "2026-04-02T15:00:00.000Z" },
  address: { city: "Warwick", state: "RI", zip: "02889", latitude: 41.7, longitude: -71.42 },
  job_fields: { job_type: { name: "Gutter Clean" } },
  attachments: [
    { id: "a", url: "https://files.example/before.jpg", file_type: "image/jpeg" },
    { id: "b", url: "https://files.example/after.jpg", file_type: "image/jpeg" },
  ],
};

describe("pin hover previews and visitor search", () => {
  beforeAll(() => {
    process.env.DATA_DIR = dir;
    process.env.DISABLE_AUTO_SEED = "1";
    process.env.PIN_SALT = "preview-salt";
    delete process.env.XAI_API_KEY;
    delete process.env.GOOGLE_PLACES_API_KEY;
    closeDb();
  });

  afterAll(() => closeDb());

  it("stores a composite only for a confident same-house pair and stops at the spend cap", async () => {
    expect(pairAccepted(0.91, "same front slope")).toBe(true);
    expect(pairAccepted(0.4, "same wall")).toBe(false);
    expect(pairAccepted(0.95, "mismatch, different house")).toBe(false);
    await recordJobPin(job);
    await recordJobPin({ ...job, id: "preview_job_2" });
    const jpeg = await sharp({ create: { width: 20, height: 12, channels: 3, background: "#00b2e2" } }).jpeg().toBuffer();
    const calls: number[] = [];
    const client: HcpClient = {
      listCompletedJobs: async () => ({ jobs: [], page: 1, totalPages: 1 }),
      getJob: async () => job,
      download: async () => ({ body: jpeg, contentType: "image/jpeg" }),
    };
    const first = await backfillPinPreviews(client, {
      limit: 1,
      capUsd: 20,
      caller: async ({ images }) => {
        calls.push(images.length);
        return {
          content: JSON.stringify({
            photos: [
              { index: 1, label: "before", flags: [], boxes: [] },
              { index: 2, label: "after", flags: [], boxes: [] },
            ],
            pair: { beforeIndex: 1, afterIndex: 2, heroIndex: 2, confidence: 0.93, reason: "same gutter run" },
          }),
          promptTokens: 1000,
          completionTokens: 100,
        };
      },
    });
    expect(first.previews).toBe(1);
    expect(first.spendUsd).toBeGreaterThan(0);
    const pin = listJobPins({ base: "https://jobs.example" }).find((item) => item.service === "gutter-cleaning");
    expect(pin?.beforeAfterUrl).toMatch(/^https:\/\/jobs\.example\/api\/media\/pin\/[0-9a-f]{16}$/);
    const stories = getDb().prepare(`SELECT COUNT(*) AS c FROM jobs`).get() as { c: number };
    expect(stories.c).toBe(0);
    const second = await backfillPinPreviews(client, {
      capUsd: 0.0000001,
      caller: async () => {
        throw new Error("should not spend past the cap");
      },
    });
    expect(second.stopped).toBe(true);
    expect(second.previews).toBe(0);
    expect(calls.length).toBe(1);
  });

  it("does not store a visitor address", async () => {
    const missing = await geocode(new Request("http://localhost/api/public/geocode?q=18%20Secret%20Lane"));
    expect(missing.status).toBe(503);
    process.env.GOOGLE_PLACES_API_KEY = "test";
    const original = global.fetch;
    global.fetch = (async () =>
      new Response(JSON.stringify({ results: [{ geometry: { location: { lat: 41.7, lng: -71.4 } } }] }), { status: 200 })) as typeof fetch;
    const point = await locateVisitor({ query: "18 Secret Lane, Warwick RI" }, global.fetch);
    global.fetch = original;
    delete process.env.GOOGLE_PLACES_API_KEY;
    expect(point).toEqual({ lat: 41.7, lng: -71.4 });
    getDb().pragma("wal_checkpoint(TRUNCATE)");
    const raw = fs.readFileSync(path.join(dir, "app.db"));
    expect(raw.includes(Buffer.from("18 Secret Lane"))).toBe(false);
    expect(raw.includes(Buffer.from("Secret Lane"))).toBe(false);
  });
});
