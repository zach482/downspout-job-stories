import fs from "fs";
import os from "os";
import path from "path";
import { createRequire } from "module";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bufferHasExif, stripImageMetadata } from "../src/lib/exif";
import { closeDb, getDb } from "../src/lib/db";
import { ingestHcpJob } from "../src/lib/sync";

const require = createRequire(import.meta.url);
const piexif = require("piexifjs") as {
  dump: (data: unknown) => string;
  insert: (exif: string, jpeg: string) => string;
  ImageIFD: { Artist: number; Make: number };
  GPSIFD: { GPSLatitudeRef: number; GPSLatitude: number; GPSLongitudeRef: number; GPSLongitude: number };
  GPSHelper: { degToDmsRational: (value: number) => [number, number][] };
};

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-exif-"));

async function jpegWithGps(): Promise<Buffer> {
  const base = await sharp({
    create: { width: 48, height: 32, channels: 3, background: { r: 0, g: 59, b: 75 } },
  })
    .jpeg()
    .toBuffer();
  const dataUrl = `data:image/jpeg;base64,${base.toString("base64")}`;
  const exif = piexif.dump({
    "0th": {
      [piexif.ImageIFD.Artist]: "Zephyrine Quillhouse",
      [piexif.ImageIFD.Make]: "SecretCam",
    },
    GPS: {
      [piexif.GPSIFD.GPSLatitudeRef]: "N",
      [piexif.GPSIFD.GPSLatitude]: piexif.GPSHelper.degToDmsRational(41.712345),
      [piexif.GPSIFD.GPSLongitudeRef]: "W",
      [piexif.GPSIFD.GPSLongitude]: piexif.GPSHelper.degToDmsRational(71.456789),
    },
  });
  const inserted = piexif.insert(exif, dataUrl);
  return Buffer.from(inserted.split(",")[1], "base64");
}

describe("EXIF stripping", () => {
  beforeAll(() => {
    process.env.DATA_DIR = dir;
    process.env.DISABLE_AUTO_SEED = "1";
    closeDb();
  });

  afterAll(() => {
    closeDb();
  });

  it("removes GPS and camera tags when an image is re-encoded", async () => {
    const input = await jpegWithGps();
    expect(bufferHasExif(input)).toBe(true);
    const before = await sharp(input).metadata();
    expect(before.exif).toBeTruthy();

    const stripped = await stripImageMetadata(input);
    expect(bufferHasExif(stripped.buffer)).toBe(false);
    expect(stripped.buffer.includes(Buffer.from("Zephyrine"))).toBe(false);
    expect(stripped.buffer.includes(Buffer.from("SecretCam"))).toBe(false);
    expect(stripped.buffer.includes(Buffer.from("Exif"))).toBe(false);
    const after = await sharp(stripped.buffer).metadata();
    expect(after.exif).toBeUndefined();
    expect(after.width).toBeGreaterThan(0);
  });

  it("stores the stripped file when a Housecall Pro attachment is ingested", async () => {
    const input = await jpegWithGps();
    expect(bufferHasExif(input)).toBe(true);
    await ingestHcpJob(
      {
        id: "job_exif",
        description: "Roof wash",
        work_status: "completed",
        work_timestamps: { completed_at: "2026-09-01T15:00:00.000Z" },
        address: { city: "Warwick", state: "RI", zip: "02889", latitude: 41.71, longitude: -71.41 },
        job_fields: { job_type: { name: "Washing" } },
        tags: ["Roof Wash"],
        attachments: [{ id: "att_exif", file_name: "after.jpg", url: "https://files.example/after.jpg", file_type: "image/jpeg" }],
      },
      {
        download: async () => ({ body: input, contentType: "image/jpeg" }),
      },
    );
    const photo = getDb().prepare(`SELECT storage_key FROM photos`).get() as { storage_key: string };
    const stored = fs.readFileSync(path.join(dir, "uploads", photo.storage_key));
    expect(bufferHasExif(stored)).toBe(false);
    expect(stored.includes(Buffer.from("Zephyrine"))).toBe(false);
    expect(stored.includes(Buffer.from("SecretCam"))).toBe(false);
  });
});
