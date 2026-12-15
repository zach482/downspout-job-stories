import crypto from "crypto";
import { getDb } from "./db";
import { addPhoto } from "./jobs";
import { suggestPhotoRole } from "./photo-role";
import { blurRegions, downscaleForVision, renderBeforeAfter, renderSocial } from "./composites";
import { deleteStoredObject, readStoredObject, putStoredObject } from "./storage";
import {
  classifyJobPhotos,
  estimateVisionCostUsd,
  liveVisionCaller,
  visionModel,
  type ClassifiedPhoto,
  type VisionBox,
  type VisionCaller,
  type VisionLabel,
} from "./vision";

export const HIGH_CONFIDENCE = 0.8;
/** One matched pair, plus a second pair when VISION_MAX_PHOTOS is 4. */
export const VISION_KEEP_DEFAULT = 4;

export function visionKeepLimit(): number {
  const raw = Number(process.env.VISION_MAX_PHOTOS ?? VISION_KEEP_DEFAULT);
  if (!Number.isFinite(raw)) return VISION_KEEP_DEFAULT;
  return Math.min(4, Math.max(2, Math.round(raw)));
}
export const DEFAULT_VISION_BATCH = 8;
export const DEFAULT_VISION_DELAY_MS = 1200;

type SourcePhoto = {
  id: string;
  storage_key: string;
  sort_order: number;
  captured_at: string | null;
  review_flag: string;
  role: string;
  role_confirmed: number;
  suggested_role: string;
  width: number | null;
  height: number | null;
};

export type PairChoice = {
  beforeIndex: number;
  afterIndex: number;
  heroIndex: number;
  confidence: number;
  reason: string;
};

export function photoUsable(flags: string[], boxes: { flag: string }[]): boolean {
  if (flags.includes("face")) return false;
  for (const flag of ["house_number", "license_plate"]) {
    if (flags.includes(flag) && !boxes.some((box) => box.flag === flag)) return false;
  }
  return true;
}

export function choosePair(
  photos: { label: VisionLabel; flags: string[]; boxes: { flag: string }[] }[],
  suggested: {
    beforeIndex: number | null;
    afterIndex: number | null;
    heroIndex: number | null;
    confidence: number;
    reason: string;
  } | null,
): PairChoice | null {
  const usableBefore = (index: number) =>
    index >= 0 && photos[index]?.label === "before" && photoUsable(photos[index].flags, photos[index].boxes);
  const usableAfter = (index: number) =>
    index >= 0 && photos[index]?.label === "after" && photoUsable(photos[index].flags, photos[index].boxes);
  let before = suggested?.beforeIndex != null ? suggested.beforeIndex - 1 : -1;
  let after = suggested?.afterIndex != null ? suggested.afterIndex - 1 : -1;
  let replaced = false;
  if (!usableBefore(before)) {
    before = photos.findIndex((photo, index) => photo.label === "before" && photoUsable(photo.flags, photo.boxes));
    replaced = true;
  }
  if (!usableAfter(after) || after === before) {
    after = photos.findIndex(
      (photo, index) => index !== before && photo.label === "after" && photoUsable(photo.flags, photo.boxes),
    );
    replaced = true;
  }
  if (before < 0 || after < 0) return null;
  let hero = suggested?.heroIndex != null ? suggested.heroIndex - 1 : after;
  const heroPhoto = photos[hero];
  if (!heroPhoto || !photoUsable(heroPhoto.flags, heroPhoto.boxes) || (heroPhoto.label !== "before" && heroPhoto.label !== "after")) {
    hero = after;
  }
  const confidence = Math.min(1, Math.max(0, suggested?.confidence ?? (replaced ? 0.4 : 0.45)));
  return {
    beforeIndex: before,
    afterIndex: after,
    heroIndex: hero,
    confidence: replaced ? Math.min(confidence, 0.55) : confidence,
    reason: suggested?.reason || "Matched from capture time.",
  };
}

/**
 * Keep 1–2 befores and 1–2 afters: the best same-angle pair, then a second pair
 * when the cap allows. Returns no indexes unless both sides exist.
 */
export function selectStoryPhotos(
  photos: { label: VisionLabel; flags: string[]; boxes: { flag: string }[] }[],
  suggested: {
    beforeIndex: number | null;
    afterIndex: number | null;
    heroIndex: number | null;
    confidence: number;
    reason: string;
  } | null,
  maxPhotos = visionKeepLimit(),
): number[] {
  const first = choosePair(photos, suggested);
  if (!first) return [];
  const chosen = [first.beforeIndex, first.afterIndex];
  if (maxPhotos <= 2) return chosen;
  const used = new Set(chosen);
  const usable = (index: number, label: "before" | "after") => {
    const photo = photos[index];
    return Boolean(photo && photo.label === label && !photo.flags.includes("screenshot") && photoUsable(photo.flags, photo.boxes));
  };
  const farthest = (label: "before" | "after") => {
    const pool = photos
      .map((_, index) => index)
      .filter((index) => !used.has(index) && usable(index, label));
    pool.sort((a, b) => {
      const gap = (index: number) => Math.min(...chosen.map((pick) => Math.abs(pick - index)));
      return gap(b) - gap(a);
    });
    return pool[0];
  };
  const extraBefore = farthest("before");
  const extraAfter = farthest("after");
  if (maxPhotos >= 4 && extraBefore != null && extraAfter != null) {
    chosen.push(extraBefore, extraAfter);
  } else if (maxPhotos >= 3) {
    const extra = extraBefore ?? extraAfter;
    if (extra != null) chosen.push(extra);
  }
  return chosen.slice(0, maxPhotos);
}

function sourcePhotos(jobId: string): SourcePhoto[] {
  return getDb()
    .prepare(
      `SELECT id, storage_key, sort_order, captured_at, review_flag, role, role_confirmed, suggested_role, width, height
       FROM photos WHERE job_id = ? AND COALESCE(asset_kind, '') = '' ORDER BY sort_order ASC, created_at ASC`,
    )
    .all(jobId) as SourcePhoto[];
}

function jobMeta(jobId: string): { completed_at: string | null; title: string; status: string; source: string } | undefined {
  return getDb()
    .prepare(`SELECT completed_at, title, status, source FROM jobs WHERE id = ?`)
    .get(jobId) as { completed_at: string | null; title: string; status: string; source: string } | undefined;
}

async function loadJpeg(key: string): Promise<Buffer | null> {
  const file = await readStoredObject(key);
  if (!file) return null;
  return file.body;
}

function heuristicLabels(photos: SourcePhoto[], completedAt: string | null): ClassifiedPhoto[] {
  return photos.map((photo, index) => {
    const suggestion = suggestPhotoRole({
      capturedAt: photo.captured_at,
      completedAt,
      index,
      count: photos.length,
    });
    const screenshot = (photo.review_flag || "").includes("screenshot");
    const label: VisionLabel = screenshot ? "other" : suggestion.role === "general" ? "other" : suggestion.role;
    return {
      index: index + 1,
      label,
      flags: screenshot ? ["screenshot"] : [],
      boxes: [],
      note: suggestion.reason,
    };
  });
}

async function storeComposite(
  jobId: string,
  kind: "before_after" | "social",
  buffer: Buffer,
  width: number,
  height: number,
  alt: string,
): Promise<string> {
  const db = getDb();
  const existing = db
    .prepare(`SELECT id, storage_key FROM photos WHERE job_id = ? AND asset_kind = ?`)
    .all(jobId, kind) as { id: string; storage_key: string }[];
  for (const row of existing) {
    await deleteStoredObject(row.storage_key).catch(() => undefined);
    db.prepare(`DELETE FROM photos WHERE id = ?`).run(row.id);
  }
  const storageKey = `photos/${crypto.randomUUID()}.jpg`;
  await putStoredObject(storageKey, buffer, "image/jpeg");
  return addPhoto({
    jobId,
    storageKey,
    role: "general",
    attachmentId: null,
    width,
    height,
    alt,
    roleConfirmed: true,
    hidden: true,
    assetKind: kind,
    suggestedRole: kind,
    suggestionReason: "Generated before/after composite.",
  });
}

async function writeComposites(jobId: string, title: string, before: Buffer, after: Buffer): Promise<void> {
  const side = await renderBeforeAfter(before, after);
  const social = await renderSocial(before, after);
  await storeComposite(jobId, "before_after", side.buffer, side.width, side.height, `Before and after, ${title}`);
  await storeComposite(jobId, "social", social.buffer, social.width, social.height, `Before and after square, ${title}`);
}

function rememberClassification(photo: SourcePhoto, classified: ClassifiedPhoto | undefined): void {
  const label = classified?.label || "other";
  const suggested = label === "before" || label === "after" ? label : "general";
  const flags = [...(classified?.flags || [])];
  const reason = classified?.note || (label === "other" ? "Not a useful before or after." : "Suggested from the photos on this job.");
  const boxes = JSON.stringify(classified?.boxes || []);
  getDb()
    .prepare(
      `UPDATE photos SET suggested_role = ?, suggestion_reason = ?, vision_label = ?, vision_boxes = ?, review_flag = ?
       WHERE id = ?`,
    )
    .run(suggested, reason.slice(0, 240), label, boxes, flags.join(","), photo.id);
}

async function frameForComposite(photo: SourcePhoto, boxes: VisionBox[]): Promise<Buffer | null> {
  const original = await loadJpeg(photo.storage_key);
  if (!original) return null;
  return blurRegions(original, boxes);
}

export async function classifyAndPair(jobId: string, caller?: VisionCaller): Promise<{
  paired: boolean;
  confidence: number;
  estimatedCostUsd: number;
  model: string;
  photos: number;
}> {
  const job = jobMeta(jobId);
  const photos = sourcePhotos(jobId);
  if (!job || job.source === "seed" || !photos.length) {
    getDb().prepare(`UPDATE jobs SET vision_status = 'skipped', vision_cost_usd = 0 WHERE id = ?`).run(jobId);
    return { paired: false, confidence: 0, estimatedCostUsd: 0, model: "", photos: photos.length };
  }
  getDb().prepare(`UPDATE jobs SET vision_status = 'pending' WHERE id = ?`).run(jobId);
  const files: Buffer[] = [];
  for (const photo of photos) {
    const body = await loadJpeg(photo.storage_key);
    files.push(body || Buffer.alloc(0));
  }
  const usableFiles = await Promise.all(files.map(async (file) => (file.length ? downscaleForVision(file).catch(() => file) : file)));
  let classified: ClassifiedPhoto[] = [];
  let pairSuggestion: JobPair | null = null;
  let model = "heuristic";
  let cost = 0;
  let error = "";
  const key = process.env.XAI_API_KEY?.trim();
  if (key && usableFiles.every((file) => file.length)) {
    const estimate = estimateVisionCostUsd(usableFiles.length);
    console.log(
      `vision job ${jobId} photos=${usableFiles.length} model=${visionModel()} estimate=$${estimate.toFixed(4)}`,
    );
    try {
      const vision = await classifyJobPhotos(usableFiles, caller);
      if (vision) {
        classified = vision.photos;
        pairSuggestion = vision.pair;
        model = visionModel();
        cost = vision.usage
          ? estimateVisionCostUsd(usableFiles.length, vision.usage.promptTokens, vision.usage.completionTokens)
          : estimate;
      } else {
        error = "Vision reply could not be read. Used the capture-time suggestion.";
      }
    } catch (caught) {
      error = caught instanceof Error ? caught.message : "Vision request failed";
    }
  }
  if (!classified.length) {
    classified = heuristicLabels(photos, job.completed_at);
    model = key ? "heuristic-fallback" : "heuristic";
    cost = 0;
    pairSuggestion = {
      beforeIndex: classified.find((item) => item.label === "before")?.index ?? null,
      afterIndex: classified.find((item) => item.label === "after")?.index ?? null,
      heroIndex: classified.find((item) => item.label === "after")?.index ?? null,
      confidence: 0.45,
      reason: classified.find((item) => item.note)?.note || "Matched from capture time.",
    };
  }
  const choice = choosePair(
    classified.map((item) => ({ label: item.label, flags: item.flags, boxes: item.boxes })),
    pairSuggestion,
  );
  photos.forEach((photo, index) => rememberClassification(photo, classified.find((item) => item.index === index + 1)));
  if (!choice) {
    getDb()
      .prepare(
        `UPDATE jobs SET vision_status = ?, vision_model = ?, vision_cost_usd = ?, vision_error = ?, pair_confidence = NULL,
          pair_before_id = NULL, pair_after_id = NULL, pair_hero_id = NULL, pair_reason = ? WHERE id = ?`,
      )
      .run(error ? "error" : "done", model, cost, error, "No usable before and after pair.", jobId);
    return { paired: false, confidence: 0, estimatedCostUsd: cost, model, photos: photos.length };
  }
  const before = photos[choice.beforeIndex];
  const after = photos[choice.afterIndex];
  const hero = photos[choice.heroIndex] || after;
  const beforeClass = classified.find((item) => item.index === choice.beforeIndex + 1);
  const afterClass = classified.find((item) => item.index === choice.afterIndex + 1);
  const beforeJpeg = await frameForComposite(before, beforeClass?.boxes || []);
  const afterJpeg = await frameForComposite(after, afterClass?.boxes || []);
  if (beforeJpeg && afterJpeg) await writeComposites(jobId, job.title, beforeJpeg, afterJpeg);
  getDb()
    .prepare(
      `UPDATE jobs SET vision_status = 'done', vision_model = ?, vision_cost_usd = ?, vision_error = ?, pair_before_id = ?,
        pair_after_id = ?, pair_hero_id = ?, pair_confidence = ?, pair_reason = ?, compare_mode = 'slider' WHERE id = ?`,
    )
    .run(model, cost, error, before.id, after.id, hero.id, choice.confidence, choice.reason, jobId);
  return { paired: true, confidence: choice.confidence, estimatedCostUsd: cost, model, photos: photos.length };
}

type JobPair = {
  beforeIndex: number | null;
  afterIndex: number | null;
  heroIndex: number | null;
  confidence: number;
  reason: string;
};

export async function rebuildComposites(jobId: string): Promise<void> {
  const job = jobMeta(jobId);
  const photos = sourcePhotos(jobId);
  if (!job || photos.length < 2) return;
  const confirmedBefore = photos.find((photo) => photo.role === "before" && photo.role_confirmed === 1);
  const confirmedAfter = photos.find((photo) => photo.role === "after" && photo.role_confirmed === 1);
  const suggestedBefore = photos.find((photo) => photo.suggested_role === "before");
  const suggestedAfter = photos.find((photo) => photo.suggested_role === "after");
  const before = confirmedBefore || suggestedBefore;
  const after = confirmedAfter || suggestedAfter;
  if (!before || !after || before.id === after.id) return;
  const beforeBoxes = boxesFor(before.id);
  const afterBoxes = boxesFor(after.id);
  const beforeJpeg = await frameForComposite(before, beforeBoxes);
  const afterJpeg = await frameForComposite(after, afterBoxes);
  if (!beforeJpeg || !afterJpeg) return;
  await writeComposites(jobId, job.title, beforeJpeg, afterJpeg);
  const hero = photos.find((photo) => photo.role_confirmed === 1 && photo.id !== before.id && photo.role === "general") || after;
  getDb()
    .prepare(`UPDATE jobs SET pair_before_id = ?, pair_after_id = ?, pair_hero_id = ?, compare_mode = 'slider' WHERE id = ?`)
    .run(before.id, after.id, hero.id, jobId);
}

function boxesFor(photoId: string): VisionBox[] {
  const row = getDb().prepare(`SELECT vision_boxes FROM photos WHERE id = ?`).get(photoId) as { vision_boxes: string } | undefined;
  if (!row?.vision_boxes) return [];
  try {
    const parsed = JSON.parse(row.vision_boxes) as VisionBox[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function approveSuggestedPair(jobId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const row = getDb()
    .prepare(`SELECT pair_before_id, pair_after_id, pair_hero_id, status FROM jobs WHERE id = ?`)
    .get(jobId) as
    | { pair_before_id: string | null; pair_after_id: string | null; pair_hero_id: string | null; status: string }
    | undefined;
  if (!row?.pair_before_id || !row.pair_after_id) return { ok: false, error: "This job has no suggested before and after pair." };
  const hero = row.pair_hero_id || row.pair_after_id;
  const db = getDb();
  const now = new Date().toISOString();
  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE photos SET hidden = 1, is_cover = 0 WHERE job_id = ? AND COALESCE(asset_kind, '') = '' AND id NOT IN (?, ?, ?)`,
    ).run(jobId, row.pair_before_id, row.pair_after_id, hero);
    db.prepare(`UPDATE photos SET role = 'general', is_cover = 0 WHERE job_id = ? AND COALESCE(asset_kind, '') = '' AND role IN ('before', 'after')`).run(
      jobId,
    );
    db.prepare(`UPDATE photos SET role = 'before', role_confirmed = 1, hidden = 0 WHERE id = ?`).run(row.pair_before_id);
    db.prepare(`UPDATE photos SET role = 'after', role_confirmed = 1, hidden = 0, is_cover = ? WHERE id = ?`).run(
      hero === row.pair_after_id ? 1 : 0,
      row.pair_after_id,
    );
    db.prepare(`UPDATE photos SET is_cover = 1, role_confirmed = 1, hidden = 0 WHERE id = ?`).run(hero);
    db.prepare(`UPDATE jobs SET status = 'published', curated = 1, compare_mode = 'slider', updated_at = ? WHERE id = ?`).run(now, jobId);
  });
  tx();
  await rebuildComposites(jobId);
  return { ok: true };
}

export async function approveHighConfidence(): Promise<{ approved: number; skipped: number }> {
  const rows = getDb()
    .prepare(
      `SELECT id FROM jobs WHERE status = 'draft' AND pair_confidence >= ? AND pair_before_id IS NOT NULL AND pair_after_id IS NOT NULL`,
    )
    .all(HIGH_CONFIDENCE) as { id: string }[];
  let approved = 0;
  for (const row of rows) {
    const result = await approveSuggestedPair(row.id);
    if (result.ok) approved += 1;
  }
  const pending = getDb().prepare(`SELECT COUNT(*) AS c FROM jobs WHERE status = 'draft'`).get() as { c: number };
  return { approved, skipped: pending.c };
}

export type VisionRun = {
  jobsSeen: number;
  jobsPaired: number;
  photosSeen: number;
  estimatedCostUsd: number;
  remaining: number;
  model: string;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runVisionBackfill(options?: {
  limit?: number;
  delayMs?: number;
  caller?: VisionCaller;
}): Promise<VisionRun> {
  const limit = Math.min(40, Math.max(1, options?.limit ?? DEFAULT_VISION_BATCH));
  const delayMs = Math.max(0, options?.delayMs ?? Number(process.env.VISION_DELAY_MS || DEFAULT_VISION_DELAY_MS));
  const rows = getDb()
    .prepare(
      `SELECT id FROM jobs
       WHERE status = 'draft' AND source != 'seed' AND COALESCE(hcp_job_id, '') NOT LIKE 'seed_%'
         AND COALESCE(vision_status, '') != 'done'
       ORDER BY created_at ASC
       LIMIT ?`,
    )
    .all(limit) as { id: string }[];
  const runId = crypto.randomUUID();
  const started = new Date().toISOString();
  getDb()
    .prepare(
      `INSERT INTO vision_runs (id, started_at, status, jobs_seen, jobs_paired, photos_seen, estimated_cost_usd)
       VALUES (?, ?, 'running', 0, 0, 0, 0)`,
    )
    .run(runId, started);
  let jobsPaired = 0;
  let photosSeen = 0;
  let cost = 0;
  let model = visionModel();
  for (let index = 0; index < rows.length; index += 1) {
    if (index > 0 && delayMs) await sleep(delayMs);
    const result = await classifyAndPair(rows[index].id, options?.caller);
    photosSeen += result.photos;
    cost += result.estimatedCostUsd;
    if (result.model) model = result.model;
    if (result.paired) jobsPaired += 1;
    console.log(
      `vision backfill ${index + 1}/${rows.length} job=${rows[index].id} paired=${result.paired} cost=$${result.estimatedCostUsd.toFixed(4)} running=$${cost.toFixed(4)}`,
    );
  }
  const remaining = (
    getDb()
      .prepare(
        `SELECT COUNT(*) AS c FROM jobs WHERE status = 'draft' AND source != 'seed' AND COALESCE(vision_status, '') != 'done'`,
      )
      .get() as { c: number }
  ).c;
  getDb()
    .prepare(
      `UPDATE vision_runs SET finished_at = ?, status = 'success', jobs_seen = ?, jobs_paired = ?, photos_seen = ?, estimated_cost_usd = ? WHERE id = ?`,
    )
    .run(new Date().toISOString(), rows.length, jobsPaired, photosSeen, cost, runId);
  console.log(
    `vision backfill done jobs=${rows.length} paired=${jobsPaired} photos=${photosSeen} estimate=$${cost.toFixed(4)} remaining=${remaining} model=${model}`,
  );
  return { jobsSeen: rows.length, jobsPaired, photosSeen, estimatedCostUsd: Math.round(cost * 1_000_000) / 1_000_000, remaining, model };
}

export function latestVisionRun(): { estimatedCostUsd: number; jobsPaired: number; remaining: number; finishedAt: string | null } | null {
  const row = getDb()
    .prepare(`SELECT estimated_cost_usd, jobs_paired, finished_at FROM vision_runs ORDER BY started_at DESC LIMIT 1`)
    .get() as { estimated_cost_usd: number; jobs_paired: number; finished_at: string | null } | undefined;
  if (!row) return null;
  const remaining = (
    getDb()
      .prepare(
        `SELECT COUNT(*) AS c FROM jobs WHERE status = 'draft' AND source != 'seed' AND COALESCE(vision_status, '') != 'done'`,
      )
      .get() as { c: number }
  ).c;
  return {
    estimatedCostUsd: row.estimated_cost_usd,
    jobsPaired: row.jobs_paired,
    remaining,
    finishedAt: row.finished_at,
  };
}

/** Classify draft photos already on disk and delete anything that is not a kept before/after. */
export async function pruneDraftPhotoLibrary(options?: {
  limit?: number;
  caller?: VisionCaller;
}): Promise<{ jobs: number; removed: number }> {
  if (!process.env.XAI_API_KEY?.trim()) return { jobs: 0, removed: 0 };
  const limit = Math.min(8, Math.max(1, options?.limit ?? 4));
  const jobs = getDb()
    .prepare(
      `SELECT id FROM jobs
       WHERE status = 'draft' AND source != 'seed' AND COALESCE(vision_status, '') != 'kept'
       ORDER BY completed_at DESC
       LIMIT ?`,
    )
    .all(limit) as { id: string }[];
  let removed = 0;
  let worked = 0;
  for (const job of jobs) {
    const photos = getDb()
      .prepare(
        `SELECT id, storage_key FROM photos WHERE job_id = ? AND COALESCE(asset_kind, '') = '' ORDER BY sort_order ASC, created_at ASC`,
      )
      .all(job.id) as { id: string; storage_key: string }[];
    if (!photos.length) {
      getDb().prepare(`UPDATE jobs SET vision_status = 'kept' WHERE id = ?`).run(job.id);
      continue;
    }
    const files: Buffer[] = [];
    for (const photo of photos) {
      const stored = await readStoredObject(photo.storage_key);
      const body = stored?.body;
      files.push(body && body.length ? await downscaleForVision(body).catch(() => body) : Buffer.alloc(0));
    }
    const usable = files.map((file, index) => ({ file, index })).filter((item) => item.file.length > 0);
    const estimate = estimateVisionCostUsd(Math.max(1, usable.length));
    console.log(`vision cleanup job ${job.id} photos=${usable.length} estimate=$${estimate.toFixed(4)}`);
    const vision = usable.length ? await classifyJobPhotos(usable.map((item) => item.file), options?.caller) : null;
    const classified = photos.map((_, index) => {
      const slot = usable.findIndex((item) => item.index === index);
      const label = slot >= 0 ? vision?.photos.find((item) => item.index === slot + 1) : undefined;
      return { label: label?.label || "other", flags: label?.flags || [], boxes: label?.boxes || [] };
    });
    const keep = new Set(selectStoryPhotos(classified, vision?.pair || null));
    for (let index = 0; index < photos.length; index += 1) {
      if (keep.has(index)) {
        const label = classified[index].label === "before" ? "before" : "after";
        getDb().prepare(`UPDATE photos SET suggested_role = ?, vision_label = ? WHERE id = ?`).run(label, label, photos[index].id);
        continue;
      }
      await deleteStoredObject(photos[index].storage_key).catch(() => undefined);
      getDb().prepare(`DELETE FROM photos WHERE id = ?`).run(photos[index].id);
      removed += 1;
    }
    getDb()
      .prepare(`UPDATE jobs SET vision_status = 'kept', vision_model = ?, vision_cost_usd = ? WHERE id = ?`)
      .run(visionModel(), estimate, job.id);
    if (keep.size >= 2) await rebuildComposites(job.id).catch(() => undefined);
    worked += 1;
  }
  return { jobs: worked, removed };
}

export { liveVisionCaller };
