import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "../src/lib/db";
import { signWebhook, verifyWebhookSignature } from "../src/lib/hcp-signature";
import { updateSettings } from "../src/lib/settings";
import { handleWebhook, ingestHcpJob } from "../src/lib/sync";
import type { HcpClient, HcpJob } from "../src/lib/hcp";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-hmac-"));
const secret = "whsec_test";

function signed(raw: string, timestamp = String(Math.floor(Date.now() / 1000))) {
  return { raw, timestamp, signature: signWebhook(secret, timestamp, raw) };
}

const completedJob: HcpJob = {
  id: "job_live_1",
  description: "Gutter clean",
  work_status: "complete rated",
  work_timestamps: { completed_at: "2026-10-02T15:00:00.000Z" },
  address: { city: "Cranston", state: "RI", zip: "02920", street: "10 Private Lane", latitude: 41.78, longitude: -71.44 },
  tags: ["Gutter Cleaning"],
  job_fields: { job_type: { name: "Gutter Clean" } },
  attachments: [],
};

describe("Housecall Pro webhook signatures", () => {
  beforeAll(() => {
    process.env.DATA_DIR = dir;
    process.env.DISABLE_AUTO_SEED = "1";
    process.env.HOUSECALL_PRO_WEBHOOK_SECRET = secret;
    closeDb();
  });

  afterAll(() => {
    closeDb();
  });

  it("accepts an HMAC of timestamp + '.' + the raw body", () => {
    const { raw, timestamp, signature } = signed('{"event":"job.completed","job":{"id":"job_1"}}');
    expect(verifyWebhookSignature({ secret, timestamp, signature, rawBody: raw })).toBe(true);
    expect(verifyWebhookSignature({ secret, timestamp, signature: signature.toUpperCase(), rawBody: raw })).toBe(true);
  });

  it("rejects a bad signature, a mutated body, and a stale timestamp", () => {
    const { raw, timestamp, signature } = signed('{"event":"job.completed"}');
    expect(verifyWebhookSignature({ secret, timestamp, signature: "ab".repeat(32), rawBody: raw })).toBe(false);
    expect(verifyWebhookSignature({ secret, timestamp, signature, rawBody: `${raw} ` })).toBe(false);
    expect(verifyWebhookSignature({ secret, timestamp: "1677189615", signature: signWebhook(secret, "1677189615", raw), rawBody: raw, now: 1677189615 + 1000 })).toBe(false);
    expect(verifyWebhookSignature({ secret: "", timestamp, signature, rawBody: raw })).toBe(false);
  });

  it("returns 401 from the route when the signature is missing", async () => {
    const { POST } = await import("../src/app/api/webhooks/housecallpro/route");
    const response = await POST(
      new Request("http://localhost:3000/api/webhooks/housecallpro", {
        method: "POST",
        body: '{"event":"job.completed"}',
      }),
    );
    expect(response.status).toBe(401);
  });

  it("creates a draft for job.completed unless auto-publish is on", async () => {
    updateSettings({ autoPublish: false });
    const raw = JSON.stringify({ event: "job.completed", job: { id: completedJob.id } });
    const { timestamp, signature } = signed(raw);
    const client: HcpClient = {
      listCompletedJobs: async () => ({ jobs: [], page: 1, totalPages: 1 }),
      getJob: async () => completedJob,
      download: async () => null,
    };
    const result = await handleWebhook(raw, timestamp, signature, { client });
    expect(result.status).toBe(200);
    expect(result.body.jobStatus).toBe("draft");
    const row = getDb().prepare(`SELECT status FROM jobs WHERE hcp_job_id = ?`).get(completedJob.id) as { status: string };
    expect(row.status).toBe("draft");
  });

  it("publishes when auto-publish is enabled and hides the job when it is canceled", async () => {
    updateSettings({ autoPublish: true });
    await ingestHcpJob(completedJob, { download: async () => null });
    let row = getDb().prepare(`SELECT status FROM jobs WHERE hcp_job_id = ?`).get(completedJob.id) as { status: string };
    expect(row.status).toBe("published");

    const raw = JSON.stringify({ event: "job.canceled", job: { id: completedJob.id } });
    const { timestamp, signature } = signed(raw);
    const result = await handleWebhook(raw, timestamp, signature);
    expect(result.status).toBe(200);
    expect(result.body.unpublished).toBe(true);
    row = getDb().prepare(`SELECT status FROM jobs WHERE hcp_job_id = ?`).get(completedJob.id) as { status: string };
    expect(row.status).toBe("hidden");

    const deleted = JSON.stringify({ event: "job.deleted", job_id: "job_missing" });
    const missing = signed(deleted);
    const ignored = await handleWebhook(deleted, missing.timestamp, missing.signature);
    expect(ignored.status).toBe(200);
  });
});
