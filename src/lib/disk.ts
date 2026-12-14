import fs from "fs";
import os from "os";
import path from "path";
import Database from "better-sqlite3";
import sharp from "sharp";
import { dataDir, uploadsDir } from "./db";
import { limitSharp } from "./sharp-limit";

export const PHOTO_MAX_EDGE = 1600;
export const PHOTO_JPEG_QUALITY = 78;
export const MAX_DOWNLOAD_BYTES = 40 * 1024 * 1024;
export const RECOMPRESS_BYTES = 500 * 1024;
export const EMERGENCY_FREE_BYTES = 20 * 1024 * 1024;
export const STOP_FREE_BYTES = 50 * 1024 * 1024;
export const SYNC_MIN_FREE_BYTES = 1024 * 1024 * 1024;
export const MAX_PHOTOS_PER_JOB = 25;
export const MAX_PHOTOS_PER_SYNC = 400;

const IMAGE_EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic", ".heif"]);

export type DiskUsage = {
  path: string;
  totalBytes: number;
  usedBytes: number;
  freeBytes: number;
};

let freeBytesOverride: (() => number) | null = null;

/** Tests inject a free-space reading. Production always uses statfs. */
export function _setFreeBytesForTests(reader: (() => number) | null): void {
  freeBytesOverride = reader;
}

export function diskUsage(target = dataDir()): DiskUsage {
  const dir = path.resolve(target);
  fs.mkdirSync(dir, { recursive: true });
  const stats = fs.statfsSync(dir);
  const totalBytes = stats.blocks * stats.bsize;
  const freeBytes = freeBytesOverride ? freeBytesOverride() : stats.bavail * stats.bsize;
  const usedBytes = Math.max(0, totalBytes - stats.bfree * stats.bsize);
  return { path: dir, totalBytes, usedBytes, freeBytes };
}

export function photoDownloadsAllowed(freeBytes = diskUsage().freeBytes): boolean {
  return freeBytes >= SYNC_MIN_FREE_BYTES;
}

export async function compressImageFile(inputPath: string, outputPath: string): Promise<{ width: number; height: number; bytes: number }> {
  limitSharp();
  await sharp(inputPath, { failOn: "none", sequentialRead: true, pages: 1 })
    .rotate()
    .resize({ width: PHOTO_MAX_EDGE, height: PHOTO_MAX_EDGE, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: PHOTO_JPEG_QUALITY, progressive: true, chromaSubsampling: "4:2:0" })
    .toFile(outputPath);
  const meta = await sharp(outputPath).metadata();
  const bytes = fs.statSync(outputPath).size;
  if (bytes > RECOMPRESS_BYTES && (meta.width || 0) <= PHOTO_MAX_EDGE && (meta.height || 0) <= PHOTO_MAX_EDGE) {
    await sharp(outputPath, { failOn: "none", pages: 1 })
      .jpeg({ quality: 60, progressive: true, chromaSubsampling: "4:2:0" })
      .toFile(`${outputPath}.tight`);
    fs.renameSync(`${outputPath}.tight`, outputPath);
  }
  const done = await sharp(outputPath).metadata();
  return { width: done.width || meta.width || 0, height: done.height || meta.height || 0, bytes: fs.statSync(outputPath).size };
}

export async function compressImageBuffer(input: Buffer): Promise<{ buffer: Buffer; width: number; height: number }> {
  limitSharp();
  if (input.length > MAX_DOWNLOAD_BYTES) throw new Error("Image is over 40 MB");
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(osTmp()), "ds-img-"));
  const source = path.join(dir, "in");
  const output = path.join(dir, "out.jpg");
  try {
    fs.writeFileSync(source, input);
    const saved = await compressImageFile(source, output);
    fs.unlinkSync(source);
    const buffer = fs.readFileSync(output);
    return { buffer, width: saved.width, height: saved.height };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function osTmp(): string {
  return fs.realpathSync(os.tmpdir());
}

async function edgeTooLong(file: string): Promise<boolean> {
  try {
    const meta = await sharp(file, { failOn: "none", pages: 1 }).metadata();
    return (meta.width || 0) > PHOTO_MAX_EDGE || (meta.height || 0) > PHOTO_MAX_EDGE;
  } catch {
    return false;
  }
}

function walkFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const found: string[] = [];
  const stack = [dir];
  while (stack.length) {
    const current = stack.pop()!;
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile()) found.push(full);
    }
  }
  return found;
}

function isTemp(file: string): boolean {
  const base = path.basename(file);
  return base.endsWith(".tmp") || base.endsWith(".recompress") || base.endsWith(".partial") || base.endsWith(".tight");
}

function deleteFile(file: string): void {
  try {
    fs.unlinkSync(file);
  } catch {
    // already gone
  }
}

function reclaimTemps(root: string): number {
  let removed = 0;
  for (const file of walkFiles(root)) {
    if (!isTemp(file)) continue;
    deleteFile(file);
    removed += 1;
  }
  return removed;
}

function reclaimComposites(): number {
  const dbPath = path.join(dataDir(), "app.db");
  if (!fs.existsSync(dbPath)) return 0;
  let removed = 0;
  try {
    const db = new Database(dbPath, { readonly: true, fileMustExist: true });
    try {
      const rows = db.prepare(
        `SELECT storage_key FROM photos WHERE COALESCE(asset_kind, '') != ''`,
      ).all() as { storage_key: string }[];
      for (const row of rows) {
        const file = path.resolve(uploadsDir(), row.storage_key);
        const uploads = path.resolve(uploadsDir());
        if (!file.startsWith(`${uploads}${path.sep}`)) continue;
        if (!fs.existsSync(file)) continue;
        deleteFile(file);
        removed += 1;
        console.log(`disk recovery deleted regenerable composite ${row.storage_key}`);
      }
    } finally {
      db.close();
    }
  } catch (error) {
    console.log(
      `disk recovery skipped composite cleanup: ${error instanceof Error ? error.message : "database not readable"}`,
    );
  }
  return removed;
}

async function candidates(root: string): Promise<{ file: string; size: number }[]> {
  const list: { file: string; size: number }[] = [];
  for (const file of walkFiles(root)) {
    if (isTemp(file)) continue;
    const ext = path.extname(file).toLowerCase();
    if (!IMAGE_EXT.has(ext)) continue;
    let size = 0;
    try {
      size = fs.statSync(file).size;
    } catch {
      continue;
    }
    if (size > RECOMPRESS_BYTES || (await edgeTooLong(file))) list.push({ file, size });
  }
  list.sort((a, b) => b.size - a.size);
  return list;
}

type Phase = "idle" | "recovering" | "ready";

let phase: Phase = "idle";
let plannedDir = "";
let planPromise: Promise<{ files: { file: string; size: number }[] }> | null = null;
let shrinkPromise: Promise<void> | null = null;

function resetIfDirChanged(): void {
  const dir = dataDir();
  if (dir === plannedDir) return;
  plannedDir = dir;
  phase = "idle";
  planPromise = null;
  shrinkPromise = null;
}

async function plan(): Promise<{ files: { file: string; size: number }[] }> {
  limitSharp();
  const root = uploadsDir();
  fs.mkdirSync(root, { recursive: true });
  const usage = diskUsage();
  console.log(
    `disk recovery scan path=${usage.path} free=${Math.round(usage.freeBytes / 1024 / 1024)}MB`,
  );
  if (usage.freeBytes < EMERGENCY_FREE_BYTES) {
    const temps = reclaimTemps(dataDir());
    const composites = reclaimComposites();
    console.log(`disk recovery emergency deleted ${temps} temp files and ${composites} composites`);
  } else {
    reclaimTemps(uploadsDir());
  }
  const files = await candidates(root);
  console.log(`disk recovery found ${files.length} photos to shrink`);
  return { files };
}

async function shrink(files: { file: string; size: number }[]): Promise<void> {
  let shrunk = 0;
  for (let index = 0; index < files.length; index += 1) {
    const item = files[index];
    if (!fs.existsSync(item.file)) continue;
    const beforeFree = diskUsage().freeBytes;
    if (beforeFree < STOP_FREE_BYTES && item.size < RECOMPRESS_BYTES) {
      console.log("disk recovery paused: free space is under 50 MB");
      break;
    }
    const tmp = `${item.file}.recompress`;
    try {
      const saved = await compressImageFile(item.file, tmp);
      if (saved.bytes >= item.size) {
        deleteFile(tmp);
        continue;
      }
      fs.renameSync(tmp, item.file);
      shrunk += 1;
      const afterFree = diskUsage().freeBytes;
      console.log(
        `disk recovery ${index + 1}/${files.length} ${path.basename(item.file)} ${item.size}B -> ${saved.bytes}B free=${Math.round(afterFree / 1024 / 1024)}MB`,
      );
      if (afterFree < STOP_FREE_BYTES && afterFree <= beforeFree) {
        console.log("disk recovery paused: free space is under 50 MB and did not increase");
        break;
      }
    } catch (error) {
      deleteFile(tmp);
      console.log(
        `disk recovery skipped ${path.basename(item.file)}: ${error instanceof Error ? error.message : "compress failed"}`,
      );
      if (diskUsage().freeBytes < STOP_FREE_BYTES) break;
    }
  }
  console.log(`disk recovery done shrunk=${shrunk}`);
}

/** Fast scan. Starts the slow recompress in the background when photos are oversized. */
export async function bootDisk(): Promise<"ready" | "recovering"> {
  resetIfDirChanged();
  if (phase === "ready" && !shrinkPromise) return "ready";
  if (!planPromise) planPromise = plan();
  const planned = await planPromise;
  if (!planned.files.length) {
    phase = "ready";
    return "ready";
  }
  if (!shrinkPromise) {
    phase = "recovering";
    shrinkPromise = shrink(planned.files)
      .catch((error) => {
        console.log(`disk recovery failed: ${error instanceof Error ? error.message : "unknown"}`);
      })
      .then(() => {
        phase = "ready";
      });
  }
  return phase === "ready" ? "ready" : "recovering";
}

/** Resolves when recompress has finished. Database writes wait on this. */
export async function waitForDisk(): Promise<void> {
  const status = await bootDisk();
  if (status === "recovering" && shrinkPromise) await shrinkPromise;
}

export function isDiskReady(): boolean {
  return phase === "ready";
}
