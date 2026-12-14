import fs from "fs";
import os from "os";
import path from "path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "../src/lib/db";
import type { HcpClient, HcpJob } from "../src/lib/hcp";
import { serviceMatches } from "../src/lib/services";
import { updateSettings } from "../src/lib/settings";
import { runBackfill } from "../src/lib/sync";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-sample-"));

function job(id: string, withPhoto: boolean): HcpJob {
  return {
    id,
    description: `${id} roof wash`,
    work_status: "completed",
    work_timestamps: { completed_at: "2026-10-01T15:00:00.000Z" },
    address: { city: "Newport", state: "RI", zip: "02840", latitude: 41.49, longitude: -71.31 },
    job_fields: { job_type: { name: "Washing" } },
    tags: ["Roof Wash"],
    attachments: withPhoto ? [{ id: `${id}_photo`, file_name: "after.jpg", url: `https://files.example/${id}.jpg`, file_type: "image/jpeg" }] : [],
  };
}

describe("sample Housecall Pro import", () => {
  beforeAll(() => {
    process.env.DATA_DIR = dir;
    process.env.DISABLE_AUTO_SEED = "1";
    process.env.HCP_PAGE_DELAY_MS = "0";
    delete process.env.COMPANYCAM_API_TOKEN;
    closeDb();
  });

  afterAll(() => {
    closeDb();
    delete process.env.HCP_PAGE_DELAY_MS;
  });

  it("treats washing chips as roof, house, and siding washes", () => {
    expect(serviceMatches(["Roof Wash", "Residential"], "washing")).toBe(true);
    expect(serviceMatches(["Gutter Cleaning"], "washing")).toBe(false);
    expect(serviceMatches(["Christmas Light Takedown"], "christmas-light-install")).toBe(false);
  });

  it("imports only the requested number of photographed jobs, as drafts", async () => {
    updateSettings({ autoPublish: true });
    const jpeg = await sharp({
      create: { width: 8, height: 8, channels: 3, background: "#003b4b" },
    })
      .jpeg()
      .toBuffer();
    const jobs = [job("job_a", true), job("job_b", false), job("job_c", true)];
    const client: HcpClient = {
      listCompletedJobs: async () => ({ jobs, page: 1, totalPages: 1 }),
      getJob: async (id) => jobs.find((item) => item.id === id) || jobs[0],
      download: async () => ({ body: jpeg, contentType: "image/jpeg" }),
    };
    const run = await runBackfill("cli", client, { sampleLimit: 1 });
    expect(run.status).toBe("success");
    expect(run.jobsUpserted).toBe(1);
    const rows = getDb().prepare(`SELECT hcp_job_id, status FROM jobs`).all() as { hcp_job_id: string; status: string }[];
    expect(rows).toEqual([{ hcp_job_id: "job_a", status: "draft" }]);
    expect(fs.existsSync(dir)).toBe(true);
  });
});
