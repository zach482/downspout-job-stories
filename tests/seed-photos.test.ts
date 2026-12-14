import { readdirSync, readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { bufferHasExif } from "../src/lib/exif";
import { seedPhotoPlan } from "../src/lib/seed";

describe("example seed photos", () => {
  it("uses the stripped sample JPEGs, with pavers side by side and the aligned pairs as sliders", () => {
    const dir = path.join(process.cwd(), "public/seed-photos");
    const files = readdirSync(dir).filter((name) => name.endsWith(".jpg")).sort();
    expect(files).toEqual([
      "christmas-lights.jpg",
      "commercial-after.jpg",
      "commercial-before.jpg",
      "gutter-cleaning-after.jpg",
      "gutter-cleaning-before.jpg",
      "gutter-guards.jpg",
      "house-wash-after.jpg",
      "house-wash-before.jpg",
      "pavers-after.jpg",
      "pavers-before.jpg",
      "roof-wash-after.jpg",
      "roof-wash-before.jpg",
      "windows-after.jpg",
      "windows-before.jpg",
    ]);
    for (const name of files) {
      const buffer = readFileSync(path.join(dir, name));
      expect(bufferHasExif(buffer)).toBe(false);
      expect(buffer.subarray(0, 2).toString("hex")).toBe("ffd8");
    }
    const plan = seedPhotoPlan();
    for (const job of plan) {
      for (const file of job.files) expect(files).toContain(file.file);
    }
    expect(plan.filter((job) => job.key === "pavers").every((job) => job.compare === "pair")).toBe(true);
    expect(plan.some((job) => job.key === "pavers")).toBe(true);
    for (const key of ["christmas-lights", "gutter-guards"]) {
      const matches = plan.filter((job) => job.key === key);
      expect(matches.length).toBeGreaterThan(0);
      expect(matches.every((job) => job.compare === "single" && job.files.length === 1)).toBe(true);
    }
    for (const key of ["house-wash", "roof-wash", "windows", "commercial", "gutter-cleaning"]) {
      const matches = plan.filter((job) => job.key === key);
      expect(matches.length).toBeGreaterThan(0);
      expect(matches.every((job) => job.compare === "slider" && job.files.length === 2)).toBe(true);
    }
  });
});
