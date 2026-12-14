import fs from "fs";
import os from "os";
import path from "path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "../src/lib/db";
import { lineItemNames } from "../src/lib/hcp";
import { applyPhotoAction, toPublicJob, updateAdminJob } from "../src/lib/jobs";
import { flagForFileType, suggestPhotoRole } from "../src/lib/photo-role";
import { ingestHcpJob } from "../src/lib/sync";
import { parseVisionReply } from "../src/lib/vision";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-hcp-photos-"));

async function jpeg(): Promise<Buffer> {
  return sharp({ create: { width: 16, height: 12, channels: 3, background: "#336699" } })
    .jpeg()
    .toBuffer();
}

describe("Housecall Pro photos", () => {
  beforeAll(() => {
    process.env.DATA_DIR = dir;
    process.env.DISABLE_AUTO_SEED = "1";
    delete process.env.XAI_API_KEY;
    closeDb();
  });

  afterAll(() => {
    closeDb();
  });

  it("suggests before from an early capture and leaves job-day photos unlabeled", () => {
    expect(
      suggestPhotoRole({
        capturedAt: "2026-09-01T15:00:00.000Z",
        completedAt: "2026-09-08T15:00:00.000Z",
        index: 1,
        count: 3,
      }).role,
    ).toBe("before");
    expect(
      suggestPhotoRole({
        capturedAt: "2026-09-08T12:00:00.000Z",
        completedAt: "2026-09-08T18:00:00.000Z",
        index: 0,
        count: 2,
      }).role,
    ).toBe("general");
    expect(suggestPhotoRole({ capturedAt: null, completedAt: "2026-09-08T18:00:00.000Z", index: 0, count: 2 }).role).toBe(
      "before",
    );
    expect(suggestPhotoRole({ capturedAt: null, completedAt: "2026-09-08T18:00:00.000Z", index: 1, count: 2 }).role).toBe(
      "after",
    );
    expect(flagForFileType("image/png", "image/png")).toBe("screenshot");
  });

  it("reads line item names and a vision reply without keeping extra fields", () => {
    expect(lineItemNames({ line_items: [{ name: "Roof wash" }, { description: "Gutters" }, { name: "" }] })).toEqual([
      "Roof wash",
      "Gutters",
    ]);
    expect(parseVisionReply('Sure {"label":"before","houseNumber":true,"licensePlate":false,"face":true}')).toEqual({
      label: "before",
      flags: ["house_number", "face"],
    });
  });

  it("stores a generated file, skips a duplicate hash, and hides the original name", async () => {
    const before = await jpeg();
    const after = await sharp({ create: { width: 16, height: 12, channels: 3, background: "#99aa33" } })
      .jpeg()
      .toBuffer();
    const files = new Map<string, Buffer>([
      ["https://files.example/a", before],
      ["https://files.example/b", after],
    ]);
    const job = {
      id: "job_photos",
      description: "House wash",
      work_status: "completed",
      work_timestamps: { completed_at: "2026-09-08T18:00:00.000Z" },
      address: { city: "Newport", state: "RI", zip: "02840" },
      job_fields: { job_type: { name: "Washing" } },
      tags: ["House Wash"],
      attachments: [
        { id: "a1", file_name: "Campbell 1.png", url: "https://files.example/a", file_type: "image/jpeg" },
        { id: "a2", file_name: "Campbell 2.png", url: "https://files.example/b", file_type: "image/jpeg" },
      ],
    };
    const download = async (url: string) => ({ body: files.get(url) || before, contentType: "image/jpeg" });
    const first = await ingestHcpJob(job, { download, source: "hcp" });
    const second = await ingestHcpJob(job, { download, source: "hcp" });
    expect(first.photosSaved).toBe(2);
    expect(second.photosSaved).toBe(0);
    const rows = getDb().prepare(`SELECT id, storage_key, role_confirmed, suggested_role FROM photos WHERE COALESCE(asset_kind, '') = '' ORDER BY sort_order`).all() as {
      id: string;
      storage_key: string;
      role_confirmed: number;
      suggested_role: string;
    }[];
    expect(rows.map((row) => row.suggested_role)).toEqual(["before", "after"]);
    expect(rows.every((row) => row.role_confirmed === 0)).toBe(true);
    expect(rows.every((row) => row.storage_key.startsWith("photos/") && !row.storage_key.includes("Campbell"))).toBe(true);
    const dumped = fs.readFileSync(path.join(dir, "app.db"));
    expect(dumped.includes(Buffer.from("Campbell"))).toBe(false);

    const stored = getDb().prepare(`SELECT * FROM jobs WHERE hcp_job_id = ?`).get("job_photos") as import("../src/lib/jobs").JobRow;
    const photoRows = getDb().prepare(`SELECT * FROM photos WHERE job_id = ? ORDER BY sort_order`).all(stored.id) as import("../src/lib/jobs").PhotoRow[];
    expect(toPublicJob(stored, photoRows, [], "http://localhost").photos).toHaveLength(0);
    applyPhotoAction(rows[0].id, "hero", "http://localhost");
    expect(() => updateAdminJob(stored.id, { status: "published" }, "http://localhost")).toThrow(/Confirm or hide/);
    applyPhotoAction(rows[1].id, "hide", "http://localhost");
    const published = updateAdminJob(stored.id, { status: "published" }, "http://localhost");
    expect(published.status).toBe("published");
    expect(published.photos.some((photo) => photo.isCover && photo.roleConfirmed)).toBe(true);
    const visible = getDb().prepare(`SELECT * FROM photos WHERE job_id = ?`).all(stored.id) as import("../src/lib/jobs").PhotoRow[];
    expect(toPublicJob(stored, visible, [], "http://localhost").photos).toHaveLength(1);
  });
});
