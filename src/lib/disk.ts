import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import Database from "better-sqlite3";
import sharp from "sharp";
import { dataDir, getDb, uploadsDir } from "./db";
import { limitSharp } from "./sharp-limit";

export const PHOTO_MAX_EDGE = 1600;
export const PHOTO_JPEG_QUALITY = 78;
export const MAX_DOWNLOAD_BYTES = 40 * 1024 * 1024;
export const RECOMPRESS_BYTES = 500 * 1024;
export const EMERGENCY_FREE_BYTES = 200 * 1024 * 1024;
export const EMERGENCY_TARGET_BYTES = 300 * 1024 * 1024;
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

function photosTableHasColumn(db: Database.Database, column: string): boolean {
  const columns = db.prepare(`PRAGMA table_info(photos)`).all() as { name: string }[];
  return columns.some((item) => item.name === column);
}

/** Composites are regenerable. If asset_kind does not exist yet, match names instead of querying it. */
export function reclaimComposites(): number {
  const dbPath = path.join(dataDir(), "app.db");
  let removed = reclaimCompositeNames(uploadsDir());
  if (!fs.existsSync(dbPath)) return removed;
  let db: Database.Database | null = null;
  try {
    db = new Database(dbPath, { readonly: true, fileMustExist: true });
    if (!photosTableHasColumn(db, "asset_kind")) {
      console.log("disk recovery asset_kind column missing; cleaned composites by filename");
      return removed;
    }
    const rows = db.prepare(`SELECT storage_key FROM photos WHERE COALESCE(asset_kind, '') != ''`).all() as {
      storage_key: string;
    }[];
    const uploads = path.resolve(uploadsDir());
    for (const row of rows) {
      const file = path.resolve(uploadsDir(), row.storage_key);
      if (!file.startsWith(`${uploads}${path.sep}`) || !fs.existsSync(file)) continue;
      deleteFile(file);
      removed += 1;
      console.log(`disk recovery deleted regenerable composite ${row.storage_key}`);
    }
  } catch (error) {
    console.log(
      `disk recovery skipped composite cleanup: ${error instanceof Error ? error.message : "database not readable"}`,
    );
  } finally {
    db?.close();
  }
  return removed;
}

function reclaimCompositeNames(root: string): number {
  let removed = 0;
  for (const file of walkFiles(root)) {
    const base = path.basename(file).toLowerCase();
    const rel = file.replace(/\\/g, "/").toLowerCase();
    const derivative =
      rel.includes("/derivatives/") ||
      base.includes("before_after") ||
      base.includes("before-after") ||
      base.includes("composite") ||
      base.startsWith("social-");
    if (!derivative) continue;
    deleteFile(file);
    removed += 1;
    console.log(`disk recovery deleted derivative ${path.basename(file)}`);
  }
  return removed;
}

/** Evenly keep `limit` items across time (or list order when time is unknown). */
export function pickSpread<T>(items: T[], limit: number, timeOf: (item: T) => number): T[] {
  if (items.length <= limit) return items.slice();
  const ranked = items.map((item, index) => ({ item, index, time: timeOf(item) }));
  ranked.sort((a, b) => a.time - b.time || a.index - b.index);
  const keep = new Set<number>();
  if (limit <= 1) {
    keep.add(ranked[Math.floor((ranked.length - 1) / 2)].index);
  } else {
    const last = ranked.length - 1;
    for (let i = 0; i < limit; i += 1) keep.add(ranked[Math.round((i * last) / (limit - 1))].index);
  }
  for (const row of ranked) {
    if (keep.size >= limit) break;
    keep.add(row.index);
  }
  return items.filter((_, index) => keep.has(index));
}

export function replaceFileInPlace(target: string, sourceTmp: string): void {
  const data = fs.readFileSync(sourceTmp);
  const current = fs.statSync(target).size;
  if (data.length === 0 || data.length >= current) return;
  const fd = fs.openSync(target, "r+");
  try {
    fs.writeSync(fd, data);
    fs.ftruncateSync(fd, data.length);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

function listLargePhotos(root: string): { file: string; size: number }[] {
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
    if (size > RECOMPRESS_BYTES) list.push({ file, size });
  }
  list.sort((a, b) => b.size - a.size);
  return list;
}

function storageKeyFor(file: string): string {
  const uploads = path.resolve(uploadsDir());
  const full = path.resolve(file);
  if (!full.startsWith(`${uploads}${path.sep}`)) return path.basename(file);
  return path.relative(uploads, full).split(path.sep).join("/");
}

let plannedDir = "";
let emergencyDone = false;
let emergencyPromise: Promise<void> | null = null;
let recoveryPromise: Promise<void> | null = null;

function resetIfDirChanged(): void {
  const dir = dataDir();
  if (dir === plannedDir) return;
  plannedDir = dir;
  emergencyDone = false;
  emergencyPromise = null;
  recoveryPromise = null;
}

async function runRecovery(): Promise<void> {
  limitSharp();
  const root = uploadsDir();
  try {
    fs.mkdirSync(root, { recursive: true });
  } catch {
    // The volume can be too full to create a directory. Scanning still works if it exists.
  }
  const usage = diskUsage();
  console.log(`disk recovery scan path=${usage.path} free=${Math.round(usage.freeBytes / 1024 / 1024)}MB`);
  if (usage.freeBytes < EMERGENCY_FREE_BYTES) {
    const temps = reclaimTemps(dataDir());
    const composites = reclaimComposites();
    console.log(`disk recovery emergency deleted ${temps} temp files and ${composites} composites`);
    const files = listLargePhotos(root);
    console.log(`disk recovery found ${files.length} photos to shrink`);
    await shrinkFiles(files, true);
  } else {
    reclaimTemps(uploadsDir());
  }
}

const REDOWNLOAD_NAME = "needs-redownload.txt";

function redownloadFile(): string {
  return path.join(dataDir(), REDOWNLOAD_NAME);
}

function rememberDeleted(keys: string[]): void {
  if (!keys.length) return;
  const line = `${keys.join("\n")}\n`;
  const scratch = path.join(os.tmpdir(), `ds-redownload-${process.pid}.txt`);
  fs.appendFileSync(scratch, line);
  try {
    fs.appendFileSync(redownloadFile(), line);
  } catch (error) {
    console.log(
      `disk recovery queued ${keys.length} redownloads in temp; data dir still cannot store the list (${error instanceof Error ? error.message : "write failed"})`,
    );
  }
}

/** Compress in the container tmpfs, then overwrite the original file so a full volume does not need a second copy. */
export async function shrinkFileInPlace(file: string, size: number): Promise<"shrunk" | "skipped" | "failed"> {
  limitSharp();
  const tmp = path.join(os.tmpdir(), `ds-shrink-${crypto.randomBytes(6).toString("hex")}.jpg`);
  try {
    const saved = await compressImageFile(file, tmp);
    if (saved.bytes >= size) return "skipped";
    replaceFileInPlace(file, tmp);
    return "shrunk";
  } catch (error) {
    console.log(`disk recovery skipped ${path.basename(file)}: ${error instanceof Error ? error.message : "compress failed"}`);
    return "failed";
  } finally {
    deleteFile(tmp);
    deleteFile(`${tmp}.tight`);
  }
}

async function shrinkFiles(files: { file: string; size: number }[], allowDelete: boolean): Promise<void> {
  let shrunk = 0;
  let deleted = 0;
  const forgotten: string[] = [];
  for (let index = 0; index < files.length; index += 1) {
    const item = files[index];
    if (!fs.existsSync(item.file)) continue;
    let size = item.size;
    try {
      size = fs.statSync(item.file).size;
    } catch {
      continue;
    }
    if (size <= RECOMPRESS_BYTES) continue;
    const beforeFree = diskUsage().freeBytes;
    if (!allowDelete && beforeFree < STOP_FREE_BYTES && beforeFree > 0 && size < RECOMPRESS_BYTES) break;
    const result = await shrinkFileInPlace(item.file, size);
    if (result === "shrunk") shrunk += 1;
    if (result === "failed" && allowDelete && diskUsage().freeBytes < EMERGENCY_TARGET_BYTES) {
      const before = diskUsage().freeBytes;
      forgotten.push(storageKeyFor(item.file));
      deleteFile(item.file);
      const after = diskUsage().freeBytes;
      if (after <= before && before < EMERGENCY_TARGET_BYTES && freeBytesOverride) break;
      deleted += 1;
      console.log(`disk recovery deleted ${path.basename(item.file)} (${size}B) to free space`);
    }
    if ((index + 1) % 200 === 0 || index === 0) {
      console.log(
        `disk recovery ${index + 1}/${files.length} shrunk=${shrunk} deleted=${deleted} free=${Math.round(diskUsage().freeBytes / 1024 / 1024)}MB`,
      );
    }
    if (allowDelete && diskUsage().freeBytes >= EMERGENCY_TARGET_BYTES) break;
  }
  rememberDeleted(forgotten);
  console.log(`disk recovery pass shrunk=${shrunk} deleted=${deleted} free=${Math.round(diskUsage().freeBytes / 1024 / 1024)}MB`);
}

function startRecovery(): void {
  resetIfDirChanged();
  if (recoveryPromise) return;
  let resolveEmergency: () => void = () => undefined;
  emergencyPromise = new Promise<void>((resolve) => {
    resolveEmergency = resolve;
  });
  recoveryPromise = (async () => {
    try {
      await runRecovery();
    } catch (error) {
      console.log(`disk recovery failed: ${error instanceof Error ? error.message : "unknown"}`);
    } finally {
      emergencyDone = true;
      resolveEmergency();
    }
    try {
      const rest = listLargePhotos(uploadsDir());
      console.log(`disk recovery background shrink ${rest.length} photos still over ${RECOMPRESS_BYTES} bytes`);
      await shrinkFiles(rest, false);
    } catch (error) {
      console.log(`disk recovery background failed: ${error instanceof Error ? error.message : "unknown"}`);
    }
  })();
}

/** Health checks call this. It does not wait for the 18k-file shrink. */
export async function bootDisk(): Promise<"ready" | "recovering"> {
  startRecovery();
  if (!emergencyDone && diskUsage().freeBytes < EMERGENCY_FREE_BYTES) return "recovering";
  return "ready";
}

/** Database startup waits until the volume has room for SQLite, not until every photo is small. */
export async function waitForEmergency(): Promise<void> {
  startRecovery();
  if (diskUsage().freeBytes >= EMERGENCY_TARGET_BYTES) return;
  if (emergencyPromise) await emergencyPromise;
}

/** Tests wait until the background shrink finishes. */
export async function waitForDisk(): Promise<void> {
  startRecovery();
  if (recoveryPromise) await recoveryPromise;
}

export function isDiskReady(): boolean {
  return emergencyDone || diskUsage().freeBytes >= EMERGENCY_FREE_BYTES;
}

function readRedownloadKeys(): string[] {
  const chunks: string[] = [];
  for (const file of [redownloadFile(), path.join(os.tmpdir(), `ds-redownload-${process.pid}.txt`)]) {
    if (!fs.existsSync(file)) continue;
    chunks.push(fs.readFileSync(file, "utf8"));
  }
  return [...new Set(chunks.join("\n").split(/\s+/).map((item) => item.trim()).filter(Boolean))];
}

/** After SQLite can be opened, record photos whose files were deleted to free the volume. */
export function reconcileRedownloads(): number {
  const keys = readRedownloadKeys();
  if (!keys.length) return 0;
  const db = getDb();
  let changed = 0;
  for (const key of keys) {
    const photo = db.prepare(`SELECT id, job_id FROM photos WHERE storage_key = ?`).get(key) as
      | { id: string; job_id: string }
      | undefined;
    if (!photo) continue;
    const job = db.prepare(`SELECT status FROM jobs WHERE id = ?`).get(photo.job_id) as { status: string } | undefined;
    if (job?.status === "published") {
      db.prepare(`UPDATE photos SET needs_redownload = 1, hidden = 1 WHERE id = ?`).run(photo.id);
    } else {
      db.prepare(`DELETE FROM photos WHERE id = ?`).run(photo.id);
    }
    changed += 1;
  }
  try {
    fs.writeFileSync(redownloadFile(), "");
  } catch {
    // The list remains in the temp file until the next boot.
  }
  deleteFile(path.join(os.tmpdir(), `ds-redownload-${process.pid}.txt`));
  console.log(`disk recovery marked ${changed} deleted photos for redownload`);
  return changed;
}

/** Drop draft jobs that are not among the most recent SYNC_MAX_JOBS. Published jobs stay. */
export function dropDraftsBeyondLimit(limit: number): number {
  const db = getDb();
  const jobs = db.prepare(`SELECT id, status, completed_at FROM jobs`).all() as {
    id: string;
    status: string;
    completed_at: string | null;
  }[];
  const ranked = jobs
    .map((job, index) => ({
      job,
      index,
      time: job.completed_at ? Date.parse(job.completed_at) : 0,
    }))
    .sort((a, b) => (Number.isFinite(b.time) ? b.time : 0) - (Number.isFinite(a.time) ? a.time : 0) || a.index - b.index);
  const keep = new Set(ranked.slice(0, limit).map((item) => item.job.id));
  const uploads = path.resolve(uploadsDir());
  let removed = 0;
  for (const job of jobs) {
    if (job.status === "published" || keep.has(job.id) || job.status !== "draft") continue;
    const photos = db.prepare(`SELECT storage_key FROM photos WHERE job_id = ?`).all(job.id) as { storage_key: string }[];
    for (const photo of photos) {
      const file = path.resolve(uploadsDir(), photo.storage_key);
      if (file.startsWith(`${uploads}${path.sep}`)) deleteFile(file);
    }
    db.prepare(`DELETE FROM jobs WHERE id = ?`).run(job.id);
    removed += 1;
  }
  if (removed) console.log(`disk recovery removed ${removed} draft jobs outside the ${limit} most recent`);
  return removed;
}

/** Draft jobs keep 25 photos spread across capture time. Published jobs are left alone. */
export function trimDraftPhotoExtras(): number {
  const db = getDb();
  const jobs = db.prepare(`SELECT id FROM jobs WHERE status = 'draft'`).all() as { id: string }[];
  const uploads = path.resolve(uploadsDir());
  let removed = 0;
  for (const job of jobs) {
    const photos = db
      .prepare(
        `SELECT id, storage_key, captured_at, sort_order FROM photos
         WHERE job_id = ? AND COALESCE(asset_kind, '') = '' ORDER BY sort_order ASC, created_at ASC`,
      )
      .all(job.id) as { id: string; storage_key: string; captured_at: string | null; sort_order: number }[];
    if (photos.length <= MAX_PHOTOS_PER_JOB) continue;
    const keep = new Set(
      pickSpread(photos, MAX_PHOTOS_PER_JOB, (photo) => {
        const time = photo.captured_at ? Date.parse(photo.captured_at) : Number.NaN;
        return Number.isFinite(time) ? time : photo.sort_order;
      }).map((photo) => photo.id),
    );
    for (const photo of photos) {
      if (keep.has(photo.id)) continue;
      const file = path.resolve(uploadsDir(), photo.storage_key);
      if (file.startsWith(`${uploads}${path.sep}`)) deleteFile(file);
      db.prepare(`DELETE FROM photos WHERE id = ?`).run(photo.id);
      removed += 1;
    }
  }
  if (removed) console.log(`disk recovery removed ${removed} extra draft photos above ${MAX_PHOTOS_PER_JOB} per job`);
  return removed;
}
