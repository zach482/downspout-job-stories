import fs from "fs";
import os from "os";
import path from "path";
import { createRequire } from "module";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pickJobForPhoto, photoDownloadUrl, pullCompanyCamPhotos, type CompanyCamClient } from "../src/lib/companycam";
import { closeDb, dbFile, getDb } from "../src/lib/db";
import { bufferHasExif } from "../src/lib/exif";
import { ingestHcpJob } from "../src/lib/sync";

const require = createRequire(import.meta.url);
const piexif = require("piexifjs") as {
  dump: (data: unknown) => string;
  insert: (exif: string, jpeg: string) => string;
  ImageIFD: { Artist: number };
};

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-cc-"));
const STREET = "18 Bayberry Lane";
const NAME = "Private Homeowner";

describe("CompanyCam photo matching", () => {
  beforeAll(() => {
    process.env.DATA_DIR = dir;
    process.env.DISABLE_AUTO_SEED = "1";
    process.env.PIN_SALT = "companycam-test-salt";
    delete process.env.COMPANYCAM_API_TOKEN;
    closeDb();
  });

  afterAll(() => {
    closeDb();
  });

  it("picks the visit closest to the photo and ignores a different week", () => {
    const jobs = [
      { id: "older", addressFingerprint: "abc", completedAt: "2026-06-01T15:00:00.000Z", title: "Older" },
      { id: "newer", addressFingerprint: "abc", completedAt: "2026-09-18T15:00:00.000Z", title: "Newer" },
    ];
    const captured = Date.parse("2026-09-18T18:00:00.000Z");
    expect(pickJobForPhoto("abc", captured, jobs)).toBe("newer");
    expect(pickJobForPhoto("abc", Date.parse("2026-01-01T00:00:00.000Z"), jobs)).toBeNull();
    expect(pickJobForPhoto(null, captured, jobs)).toBeNull();
  });

  it("reads original, web, or thumbnail URIs", () => {
    expect(photoDownloadUrl({ id: "1", uris: [{ type: "web", uri: "https://cdn.example/web.jpg" }] })).toBe(
      "https://cdn.example/web.jpg",
    );
    expect(photoDownloadUrl({ id: "2", uris: [{ type: "original", url: "https://cdn.example/full.jpg" }] })).toBe(
      "https://cdn.example/full.jpg",
    );
  });

  it("attaches a matched photo through the privacy pipeline and skips internal or off-date photos", async () => {
    await ingestHcpJob(
      {
        id: "job_cc",
        description: "Roof wash",
        work_status: "completed",
        work_timestamps: { completed_at: "2026-09-18T15:00:00.000Z" },
        address: { street: STREET, city: "Warwick", state: "RI", zip: "02889", latitude: 41.71, longitude: -71.39 },
        customer: { first_name: "Private", last_name: "Homeowner", email: "private.homeowner@example.com" },
        job_fields: { job_type: { name: "Washing" } },
        tags: ["Roof Wash"],
        attachments: [],
      },
      { download: async () => null },
    );

    const plain = await sharp({
      create: { width: 24, height: 16, channels: 3, background: { r: 0, g: 178, b: 226 } },
    })
      .jpeg()
      .toBuffer();
    const dataUrl = `data:image/jpeg;base64,${plain.toString("base64")}`;
    const withExif = Buffer.from(
      piexif
        .insert(piexif.dump({ "0th": { [piexif.ImageIFD.Artist]: NAME } }), dataUrl)
        .split(",")[1],
      "base64",
    );
    expect(bufferHasExif(withExif)).toBe(true);

    const client: CompanyCamClient = {
      listProjects: async () => [
        {
          id: "proj_1",
          address: { street_address_1: STREET, city: "Warwick", state: "RI", postal_code: "02889" },
        },
      ],
      listPhotos: async () => [
        {
          id: "near",
          captured_at: Math.floor(Date.parse("2026-09-18T17:00:00.000Z") / 1000),
          description: "after the wash",
          uris: [{ type: "original", uri: "https://static.companycam.com/near.jpg" }],
        },
        {
          id: "far",
          captured_at: Math.floor(Date.parse("2026-01-02T17:00:00.000Z") / 1000),
          uris: [{ type: "original", uri: "https://static.companycam.com/far.jpg" }],
        },
        {
          id: "secret",
          internal: true,
          captured_at: Math.floor(Date.parse("2026-09-18T17:00:00.000Z") / 1000),
          uris: [{ type: "original", uri: "https://static.companycam.com/secret.jpg" }],
        },
      ],
      download: async () => ({ body: withExif, contentType: "image/jpeg" }),
    };

    const result = await pullCompanyCamPhotos(client);
    expect(result.photosSaved).toBe(1);
    expect(result.matchedProjects).toBe(1);

    const photos = getDb().prepare(`SELECT hcp_attachment_id, storage_key, role, suggested_role, role_confirmed FROM photos`).all() as {
      hcp_attachment_id: string;
      storage_key: string;
      role: string;
      suggested_role: string;
      role_confirmed: number;
    }[];
    expect(photos.map((photo) => photo.hcp_attachment_id)).toEqual(["cc:near"]);
    expect(photos[0].suggested_role).toBe("after");
    expect(photos[0].role_confirmed).toBe(0);
    expect(photos[0].role).toBe("general");
    const stored = fs.readFileSync(path.join(dir, "uploads", photos[0].storage_key));
    expect(bufferHasExif(stored)).toBe(false);
    expect(stored.includes(Buffer.from(NAME))).toBe(false);

    getDb().pragma("wal_checkpoint(TRUNCATE)");
    const raw = fs.readFileSync(dbFile());
    expect(raw.includes(Buffer.from(STREET))).toBe(false);
    expect(raw.includes(Buffer.from(NAME))).toBe(false);
    expect(raw.includes(Buffer.from("private.homeowner@example.com"))).toBe(false);
  });
});
