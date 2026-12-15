import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { getDb } from "./db";
import { readCaptureTime } from "./exif";
import {
  attachmentKey,
  customerSecrets,
  isImagePayload,
  liveHcpClient,
  roleFromFilename,
  type HcpClient,
  type HcpJob,
} from "./hcp";
import { verifyWebhookSignature } from "./hcp-signature";
import {
  addPhoto,
  findPhotoByAttachment,
  findPhotoByHash,
  getJobRowByHcpId,
  mapHcpJob,
  reresolveJob,
  storeLineItems,
  unpublishByHcpId,
  upsertMappedJob,
} from "./jobs";
import { deleteJobPinByHcpId, isTakedownOnlyJob, recordJobPin, syncJobPins } from "./job-pins";
import { backfillPinPreviews } from "./pin-previews";
import { downscaleForVision } from "./composites";
import { classifyAndPair, rebuildComposites, selectStoryPhotos } from "./pairing";
import { classifyJobPhotos, estimateVisionCostUsd, visionModel } from "./vision";
import { visionCallAllowed } from "./vision-budget";
import {
  MAX_DOWNLOAD_BYTES,
  MAX_PHOTOS_PER_JOB,
  MAX_PHOTOS_PER_SYNC,
  compressImageFile,
  diskUsage,
  photoDownloadsAllowed,
  pickSpread,
} from "./disk";
import { flagForFileType, suggestPhotoRole } from "./photo-role";
import { getSettings } from "./settings";
import { putStoredObject } from "./storage";
import { scrubText } from "./text";

export type SyncRun = {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  status: "running" | "success" | "error";
  trigger: string;
  jobsSeen: number;
  jobsUpserted: number;
  photosSaved: number;
  error: string | null;
};

type SyncRow = {
  id: string;
  started_at: string;
  finished_at: string | null;
  status: "running" | "success" | "error";
  trigger: string;
  jobs_seen: number;
  jobs_upserted: number;
  photos_saved: number;
  error: string | null;
};

function toRun(row: SyncRow): SyncRun {
  return {
    id: row.id,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    status: row.status,
    trigger: row.trigger,
    jobsSeen: row.jobs_seen,
    jobsUpserted: row.jobs_upserted,
    photosSaved: row.photos_saved,
    error: row.error,
  };
}

export function latestSyncRun(): SyncRun | null {
  const row = getDb().prepare(`SELECT * FROM sync_runs ORDER BY started_at DESC LIMIT 1`).get() as SyncRow | undefined;
  return row ? toRun(row) : null;
}

let active: Promise<SyncRun> | null = null;

export function syncInProgress(): boolean {
  return active !== null;
}

export function kickoffBackfill(trigger: "admin" | "cli" | "cron"): { ok: boolean; error?: string; alreadyRunning?: boolean } {
  if (!process.env.HOUSECALL_PRO_API_KEY) {
    return { ok: false, error: "HOUSECALL_PRO_API_KEY is not set" };
  }
  if (active) return { ok: true, alreadyRunning: true };
  active = runBackfill(trigger).finally(() => {
    active = null;
  });
  return { ok: true, alreadyRunning: false };
}

export type PhotoBudget = { limit: number; saved: number; paused: boolean };

export async function saveJobPhotos(
  job: HcpJob,
  jobId: string,
  download: HcpClient["download"],
  options?: { source?: string; downloadFile?: HcpClient["downloadFile"]; budget?: PhotoBudget },
): Promise<number> {
  const attachments = (job.attachments || []).filter((attachment) => attachment?.url);
  if (process.env.XAI_API_KEY?.trim() && options?.source !== "seed" && !isTakedownOnlyJob(job)) {
    return saveVisionKeepers(job, jobId, download, options, attachments);
  }
  const existing = getDb()
    .prepare(`SELECT COUNT(*) AS c FROM photos WHERE job_id = ? AND COALESCE(asset_kind, '') = ''`)
    .get(jobId) as { c: number };
  let room = MAX_PHOTOS_PER_JOB - existing.c;
  if (room <= 0) {
    console.log(`Photo cap reached for job ${jobId}: ${MAX_PHOTOS_PER_JOB}`);
    return 0;
  }
  const wanted = new Set(pickSpread(attachments.map((_, index) => index), room, (index) => index));
  let saved = 0;
  for (let index = 0; index < attachments.length; index += 1) {
    if (!wanted.has(index)) continue;
    if (room <= 0) {
      console.log(`Photo cap reached for job ${jobId}: ${MAX_PHOTOS_PER_JOB}`);
      break;
    }
    if (options?.budget && options.budget.saved >= options.budget.limit) {
      console.log(`Photo cap reached for this sync: ${options.budget.limit}`);
      break;
    }
    const free = diskUsage().freeBytes;
    if (!photoDownloadsAllowed(free)) {
      if (!options?.budget?.paused) {
        console.log(`Photo downloads paused: ${Math.round(free / 1024 / 1024)} MB free, under 1 GB`);
        if (options?.budget) options.budget.paused = true;
      }
      break;
    }
    const attachment = attachments[index];
    const key = attachmentKey(job.id, attachment, index);
    if (findPhotoByAttachment(jobId, key)) continue;
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "ds-photo-"));
    try {
      const stored = await prepareStoredJpeg(attachment.url || "", attachment.file_type, download, options?.downloadFile, scratch);
      if (!stored) continue;
      if (findPhotoByHash(jobId, stored.hash)) continue;
      const storageKey = `photos/${crypto.randomUUID()}.jpg`;
      await putStoredObject(storageKey, stored.buffer, "image/jpeg");
      const example = options?.source === "seed";
      const seededRole = example ? roleFromFilename(attachment.file_name) : "general";
      const suggestion = example
        ? { role: seededRole, reason: "Example photo" }
        : suggestPhotoRole({
            capturedAt: stored.capturedAt,
            completedAt: job.work_timestamps?.completed_at || job.schedule?.scheduled_end || null,
            index,
            count: attachments.length,
          });
      const reviewFlag = example ? "" : flagForFileType(attachment.file_type, "image/jpeg");
      const row = getJobRowByHcpId(job.id);
      const title = row?.title || "Completed project";
      const role = example ? seededRole : "general";
      const alt =
        role === "before" ? `Before photo of ${title}` : role === "after" ? `After photo of ${title}` : `Photo of ${title}`;
      addPhoto({
        jobId,
        storageKey,
        role,
        attachmentId: key,
        width: stored.width,
        height: stored.height,
        alt,
        contentHash: stored.hash,
        capturedAt: stored.capturedAt,
        suggestedRole: suggestion.role,
        suggestionReason: suggestion.reason,
        roleConfirmed: example,
        makeCover: example && index === 0,
        reviewFlag,
      });
      saved += 1;
      room -= 1;
      if (options?.budget) options.budget.saved += 1;
    } catch (error) {
      console.error(`Skipped attachment ${key}: ${error instanceof Error ? error.message : "download failed"}`);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  }
  if (saved > 0 && options?.source !== "seed") {
    await classifyAndPair(jobId).catch((error) => {
      console.error(`Vision pairing failed for ${jobId}: ${error instanceof Error ? error.message : "pairing failed"}`);
    });
  }
  return saved;
}

const VISION_CANDIDATES = 12;

async function saveVisionKeepers(
  job: HcpJob,
  jobId: string,
  download: HcpClient["download"],
  options: { source?: string; downloadFile?: HcpClient["downloadFile"]; budget?: PhotoBudget } | undefined,
  attachments: NonNullable<HcpJob["attachments"]>,
): Promise<number> {
  const indexes = pickSpread(
    attachments.map((_, index) => index),
    Math.min(VISION_CANDIDATES, attachments.length),
    (index) => index,
  );
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "ds-vision-"));
  const candidates: {
    index: number;
    key: string;
    buffer: Buffer;
    width: number;
    height: number;
    hash: string;
    capturedAt: string | null;
  }[] = [];
  try {
    for (const index of indexes) {
      if (options?.budget && options.budget.saved >= options.budget.limit) break;
      const free = diskUsage().freeBytes;
      if (!photoDownloadsAllowed(free)) {
        if (!options?.budget?.paused) {
          console.log(`Photo downloads paused: ${Math.round(free / 1024 / 1024)} MB free, under 1 GB`);
          if (options?.budget) options.budget.paused = true;
        }
        break;
      }
      const attachment = attachments[index];
      const key = attachmentKey(job.id, attachment, index);
      if (findPhotoByAttachment(jobId, key)) continue;
      const stored = await prepareStoredJpeg(attachment.url || "", attachment.file_type, download, options?.downloadFile, scratch);
      if (!stored) continue;
      candidates.push({ index, key, ...stored });
    }
    if (!candidates.length) return 0;
    const estimate = estimateVisionCostUsd(candidates.length);
    if (!visionCallAllowed(estimate)) return 0;
    console.log(`vision job ${jobId} photos=${candidates.length} model=${visionModel()} estimate=$${estimate.toFixed(4)}`);
    const visionInputs: Buffer[] = [];
    for (const item of candidates) visionInputs.push(await downscaleForVision(item.buffer));
    const vision = await classifyJobPhotos(visionInputs);
    const labels = candidates.map((_, index) => vision?.photos.find((photo) => photo.index === index + 1));
    const selected = selectStoryPhotos(
      labels.map((label) => ({
        label: label?.label || "other",
        flags: label?.flags || [],
        boxes: label?.boxes || [],
      })),
      vision?.pair || null,
    );
    if (!selected.length) {
      getDb()
        .prepare(`UPDATE jobs SET status = 'draft', vision_status = 'done', vision_error = ? WHERE id = ? AND curated = 0 AND status != 'hidden'`)
        .run("No before and after pair.", jobId);
      console.log(`vision job ${jobId} kept no photos`);
      return 0;
    }
    const row = getJobRowByHcpId(job.id);
    const title = row?.title || "Completed project";
    let saved = 0;
    const keptIds: string[] = [];
    for (const pick of selected) {
      const item = candidates[pick];
      const label = labels[pick];
      const role = label?.label === "before" ? "before" : "after";
      const storageKey = `photos/${crypto.randomUUID()}.jpg`;
      await putStoredObject(storageKey, item.buffer, "image/jpeg");
      const id = addPhoto({
        jobId,
        storageKey,
        role: "general",
        attachmentId: item.key,
        width: item.width,
        height: item.height,
        alt: `${role === "before" ? "Before" : "After"} photo of ${title}`,
        contentHash: item.hash,
        capturedAt: item.capturedAt,
        suggestedRole: role,
        suggestionReason: label?.note || "Grok vision kept this as a story photo.",
        visionLabel: role,
        reviewFlag: (label?.flags || []).join(","),
      });
      keptIds.push(id);
      saved += 1;
      if (options?.budget) options.budget.saved += 1;
    }
    const beforeId = keptIds[selected.findIndex((pick) => labels[pick]?.label === "before")];
    const afterId = keptIds[selected.findIndex((pick) => labels[pick]?.label === "after")];
    const confidence = vision?.pair?.confidence ?? 0.7;
    getDb()
      .prepare(
        `UPDATE jobs SET vision_status = 'done', vision_model = ?, vision_cost_usd = ?, vision_error = '',
          pair_before_id = ?, pair_after_id = ?, pair_hero_id = ?, pair_confidence = ?, pair_reason = ?, compare_mode = 'slider'
         WHERE id = ?`,
      )
      .run(visionModel(), vision?.usage ? estimateVisionCostUsd(candidates.length, vision.usage.promptTokens, vision.usage.completionTokens) : estimate, beforeId || null, afterId || null, afterId || null, confidence, vision?.pair?.reason || "Matched pair.", jobId);
    await rebuildComposites(jobId).catch(() => undefined);
    return saved;
  } catch (error) {
    console.error(`Vision ingest skipped photos for ${jobId}: ${error instanceof Error ? error.message : "classify failed"}`);
    return 0;
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

async function prepareStoredJpeg(
  url: string,
  fileType: string | undefined,
  download: HcpClient["download"],
  downloadFile: HcpClient["downloadFile"] | undefined,
  scratch: string,
): Promise<{ buffer: Buffer; width: number; height: number; hash: string; capturedAt: string | null } | null> {
  const output = path.join(scratch, "stored.jpg");
  if (downloadFile) {
    const streamed = await downloadFile(url);
    if (!streamed) return null;
    try {
      const header = Buffer.alloc(16);
      const fd = fs.openSync(streamed.file, "r");
      const read = fs.readSync(fd, header, 0, 16, 0);
      fs.closeSync(fd);
      if (!isImagePayload(undefined, fileType, streamed.contentType, header.subarray(0, read))) return null;
      const capturedAt = await readCaptureTime(streamed.file);
      const saved = await compressImageFile(streamed.file, output);
      fs.unlinkSync(streamed.file);
      const buffer = fs.readFileSync(output);
      return {
        buffer,
        width: saved.width,
        height: saved.height,
        hash: crypto.createHash("sha256").update(buffer).digest("hex"),
        capturedAt,
      };
    } finally {
      streamed.cleanup();
    }
  }
  const file = await download(url);
  if (!file) return null;
  if (file.body.length > MAX_DOWNLOAD_BYTES) {
    console.log("Skipped photo over 40 MB");
    return null;
  }
  if (!isImagePayload(undefined, fileType, file.contentType, file.body)) return null;
  const source = path.join(scratch, "original");
  fs.writeFileSync(source, file.body);
  const capturedAt = await readCaptureTime(source);
  const saved = await compressImageFile(source, output);
  fs.unlinkSync(source);
  const buffer = fs.readFileSync(output);
  return {
    buffer,
    width: saved.width,
    height: saved.height,
    hash: crypto.createHash("sha256").update(buffer).digest("hex"),
    capturedAt,
  };
}

function attachmentLooksLikeImage(fileName: string | undefined, fileType: string | undefined): boolean {
  const type = (fileType || "").toLowerCase();
  const name = (fileName || "").toLowerCase();
  return type.includes("image") || /\.(jpe?g|png|webp|gif|heic|heif)$/.test(name);
}

export async function ingestHcpJob(
  job: HcpJob,
  options?: {
    source?: string;
    download?: HcpClient["download"];
    downloadFile?: HcpClient["downloadFile"];
    photos?: boolean;
    forceDraft?: boolean;
    lineItems?: () => Promise<string[]>;
    budget?: PhotoBudget;
  },
): Promise<{ id: string; created: boolean; status: string; photosSaved: number; skipped?: boolean }> {
  const mapped = mapHcpJob(job);
  if (!mapped) return { id: "", created: false, status: "skipped", photosSaved: 0, skipped: true };
  const saved = upsertMappedJob(mapped, options?.source || "hcp", { forceDraft: options?.forceDraft });
  if (!saved.id || !mapped.completed) {
    if (job.id && !mapped.completed) deleteJobPinByHcpId(job.id);
    return { id: saved.id, created: saved.created, status: saved.status, photosSaved: 0, skipped: !mapped.completed };
  }
  const download = options?.download;
  const photosSaved =
    options?.photos === false || !download
      ? 0
      : await saveJobPhotos(job, saved.id, download, {
          source: options?.source,
          downloadFile: options?.downloadFile,
          budget: options?.budget,
        });
  let lineNames: string[] = [];
  if (saved.id && options?.lineItems) {
    try {
      lineNames = (await options.lineItems()).map((name) => scrubText(name, customerSecrets(job))).filter(Boolean);
      if (lineNames.length) storeLineItems(saved.id, lineNames);
      await reresolveJob(saved.id).catch(() => undefined);
    } catch (error) {
      console.error(`Skipped line items for ${job.id}: ${error instanceof Error ? error.message : "request failed"}`);
    }
  }
  if (saved.id && mapped.completed) await recordJobPin(job, lineNames);
  return { id: saved.id, created: saved.created, status: saved.status, photosSaved };
}

/**
 * The first production sync ran before any photo cap and paged every completed
 * Housecall Pro job it could reach, storing every attachment at full size.
 * That is why the volume held 18,042 photos. New syncs keep only the most
 * recent SYNC_MAX_JOBS (default 500), by completion date.
 */
export function syncJobLimit(): number {
  const raw = Number(process.env.SYNC_MAX_JOBS ?? 500);
  if (!Number.isFinite(raw) || raw < 1) return 500;
  return Math.min(5000, Math.floor(raw));
}

export function completionTime(job: HcpJob): number {
  const raw = job.work_timestamps?.completed_at || job.schedule?.scheduled_end || job.updated_at || job.created_at || "";
  const time = Date.parse(raw);
  return Number.isFinite(time) ? time : 0;
}

export function mostRecentCompleted(jobs: HcpJob[], limit: number): HcpJob[] {
  return jobs
    .map((job, index) => ({ job, index, time: completionTime(job) }))
    .sort((a, b) => b.time - a.time || a.index - b.index)
    .slice(0, Math.max(0, limit))
    .map((item) => item.job);
}

export async function runBackfill(
  trigger: string,
  client: HcpClient = liveHcpClient(),
  options?: { sampleLimit?: number; forceDraft?: boolean },
): Promise<SyncRun> {
  const db = getDb();
  const id = crypto.randomUUID();
  const started = new Date().toISOString();
  db.prepare(
    `INSERT INTO sync_runs (id, started_at, status, trigger, jobs_seen, jobs_upserted, photos_saved)
     VALUES (?, ?, 'running', ?, 0, 0, 0)`,
  ).run(id, started, trigger);

  let jobsSeen = 0;
  let jobsUpserted = 0;
  let photosSaved = 0;
  const budget: PhotoBudget = { limit: MAX_PHOTOS_PER_SYNC, saved: 0, paused: false };
  const sampleLimit = options?.sampleLimit && options.sampleLimit > 0 ? Math.min(60, options.sampleLimit) : 0;
  let sampled = 0;
  if (!sampleLimit) {
    await syncJobPins(client).catch((error: unknown) => {
      console.error(`Job pin sync failed: ${error instanceof Error ? error.message : "request failed"}`);
    });
    await backfillPinPreviews(client).catch((error: unknown) => {
      console.error(`Pin preview sync failed: ${error instanceof Error ? error.message : "request failed"}`);
    });
  }
  try {
    const pool: HcpJob[] = [];
    let page = 1;
    let totalPages = 1;
    do {
      const batch = await client.listCompletedJobs(page);
      totalPages = batch.totalPages || page;
      pool.push(...batch.jobs);
      page += 1;
      if (page <= totalPages && page <= 40) {
        const delay = Number(process.env.HCP_PAGE_DELAY_MS || 120);
        if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
      }
    } while (page <= totalPages && page <= 40);
    let chosen = mostRecentCompleted(pool, syncJobLimit());
    if (sampleLimit) {
      chosen = chosen
        .filter((job) =>
          (job.attachments || []).some((attachment) => attachmentLooksLikeImage(attachment.file_name, attachment.file_type)),
        )
        .slice(0, sampleLimit);
    }
    for (const job of chosen) {
      jobsSeen += 1;
      const result = await ingestHcpJob(job, {
        download: client.download,
        downloadFile: client.downloadFile,
        source: "hcp",
        forceDraft: options?.forceDraft || Boolean(sampleLimit),
        lineItems: client.getLineItems ? () => client.getLineItems!(job.id) : undefined,
        budget,
      });
      if (!result.skipped) {
        jobsUpserted += 1;
        if (sampleLimit) sampled += 1;
      }
      photosSaved += result.photosSaved;
      db.prepare(`UPDATE sync_runs SET jobs_seen = ?, jobs_upserted = ?, photos_saved = ? WHERE id = ?`).run(
        jobsSeen,
        jobsUpserted,
        photosSaved,
        id,
      );
    }

    if (process.env.COMPANYCAM_API_TOKEN && getSettings().companyCamEnabled) {
      const { pullCompanyCamPhotos } = await import("./companycam");
      const companyCam = await pullCompanyCamPhotos();
      photosSaved += companyCam.photosSaved;
    }

    const finished = new Date().toISOString();
    db.prepare(
      `UPDATE sync_runs SET status = 'success', finished_at = ?, jobs_seen = ?, jobs_upserted = ?, photos_saved = ? WHERE id = ?`,
    ).run(finished, jobsSeen, jobsUpserted, photosSaved, id);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Sync failed";
    db.prepare(`UPDATE sync_runs SET status = 'error', finished_at = ?, error = ?, jobs_seen = ?, jobs_upserted = ?, photos_saved = ? WHERE id = ?`).run(
      new Date().toISOString(),
      message.slice(0, 500),
      jobsSeen,
      jobsUpserted,
      photosSaved,
      id,
    );
  }

  const row = db.prepare(`SELECT * FROM sync_runs WHERE id = ?`).get(id) as SyncRow;
  return toRun(row);
}

function webhookJobId(payload: unknown): { event: string; jobId: string | null } {
  const record = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  const event = typeof record.event === "string" ? record.event.trim().toLowerCase() : "";
  const job = record.job && typeof record.job === "object" ? (record.job as Record<string, unknown>) : null;
  const fromJob = job && typeof job.id === "string" ? job.id : null;
  const fromTop = typeof record.job_id === "string" ? record.job_id : null;
  return { event, jobId: fromJob || fromTop };
}

export async function handleWebhook(
  rawBody: string,
  timestamp: string | null,
  signature: string | null,
  deps?: { client?: HcpClient },
): Promise<{ status: number; body: Record<string, unknown> }> {
  const secret = process.env.HOUSECALL_PRO_WEBHOOK_SECRET || "";
  if (!secret) return { status: 401, body: { error: "Webhook secret is not configured." } };
  const valid = verifyWebhookSignature({ secret, timestamp, signature, rawBody });
  if (!valid) return { status: 401, body: { error: "Invalid signature." } };

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return { status: 400, body: { error: "Invalid JSON." } };
  }
  const { event, jobId } = webhookJobId(payload);
  if (!event) return { status: 400, body: { error: "Missing event." } };
  if (event !== "job.completed" && event !== "job.updated" && event !== "job.canceled" && event !== "job.deleted") {
    return { status: 200, body: { ok: true, ignored: true } };
  }
  if (!jobId) return { status: 400, body: { error: "Missing job id." } };

  if (event === "job.canceled" || event === "job.deleted") {
    const changed = unpublishByHcpId(jobId);
    deleteJobPinByHcpId(jobId);
    return { status: 200, body: { ok: true, unpublished: changed } };
  }

  const client = deps?.client || liveHcpClient();
  try {
    const job = await client.getJob(jobId);
    const result = await ingestHcpJob(job, { download: client.download, downloadFile: client.downloadFile, source: "hcp" });
    if (client.getLineItems) {
      const lines = await client.getLineItems(jobId).catch(() => [] as string[]);
      await recordJobPin(job, lines);
    }
    return { status: 200, body: { ok: true, id: result.id, jobStatus: result.status, photosSaved: result.photosSaved } };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not refresh the job";
    return { status: 502, body: { error: message } };
  }
}
