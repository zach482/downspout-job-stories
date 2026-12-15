import crypto from "crypto";
import os from "os";
import path from "path";
import fs from "fs";
import sharp from "sharp";
import { blurRegions, downscaleForVision, renderBeforeAfter } from "./composites";
import { getDb } from "./db";
import { pickSpread } from "./disk";
import type { HcpClient } from "./hcp";
import { choosePair, HIGH_CONFIDENCE } from "./pairing";
import { putStoredObject } from "./storage";
import { classifyJobPhotos, estimateVisionCostUsd, type VisionCaller } from "./vision";
import { visionCallAllowed, visionSpendUsd, XAI_SPEND_CAP_USD } from "./vision-budget";

const CANDIDATES = 12;

export function pairAccepted(confidence: number, reason: string): boolean {
  if (!(confidence >= HIGH_CONFIDENCE)) return false;
  if (/mismatch|different (house|home|surface|property|building)/i.test(reason || "")) return false;
  return true;
}

function mark(pinKey: string, previewKey = ""): void {
  getDb().prepare(`UPDATE job_pins SET preview_status = 'done', preview_key = ? WHERE pin_key = ?`).run(previewKey, pinKey);
}

async function resized(body: Buffer): Promise<Buffer> {
  return sharp(body, { failOn: "none" })
    .rotate()
    .resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 78 })
    .toBuffer();
}

/**
 * Classify 2026 pin photos newest first. Stores one resized composite when the pair is confident.
 * Stops at the xAI cap. Does not publish a story page or keep the source photos.
 */
export async function backfillPinPreviews(
  client: HcpClient,
  options?: { caller?: VisionCaller; limit?: number },
): Promise<{ examined: number; previews: number; spendUsd: number; stopped: boolean }> {
  if (!options?.caller && !process.env.XAI_API_KEY?.trim()) {
    return { examined: 0, previews: 0, spendUsd: visionSpendUsd(), stopped: false };
  }
  const rows = getDb()
    .prepare(
      `SELECT pin_key, hcp_job_id, completed_month FROM job_pins
       WHERE completed_month LIKE '2026-%' AND hcp_job_id != '' AND COALESCE(preview_status, '') != 'done'
         AND COALESCE(service, '') != 'christmas-light-takedown'
       ORDER BY completed_month DESC, pin_key ASC
       LIMIT ?`,
    )
    .all(Math.min(5000, Math.max(1, options?.limit ?? 5000))) as { pin_key: string; hcp_job_id: string; completed_month: string }[];
  let examined = 0;
  let previews = 0;
  let stopped = false;
  for (const row of rows) {
    if (!visionCallAllowed(0)) {
      stopped = true;
      break;
    }
    examined += 1;
    let job;
    try {
      job = await client.getJob(row.hcp_job_id);
    } catch {
      continue;
    }
    const attachments = (job.attachments || []).filter((item) => item?.url);
    const picked = pickSpread(attachments, Math.min(CANDIDATES, attachments.length), () => 0);
    if (!picked.length) {
      mark(row.pin_key);
      continue;
    }
    const estimate = estimateVisionCostUsd(picked.length);
    if (!visionCallAllowed(estimate)) {
      stopped = true;
      break;
    }
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "ds-pin-"));
    try {
      const files: Buffer[] = [];
      for (const attachment of picked) {
        const downloaded = await client.download(attachment.url || "");
        if (!downloaded?.body.length) continue;
        const jpeg = await resized(downloaded.body).catch(() => null);
        if (jpeg?.length) files.push(jpeg);
      }
      if (files.length < 2) {
        mark(row.pin_key);
        continue;
      }
      const inputs: Buffer[] = [];
      for (const file of files) inputs.push(await downscaleForVision(file).catch(() => file));
      const vision = await classifyJobPhotos(inputs, options?.caller);
      const spent = visionSpendUsd();
      console.log(`pin vision spend=$${spent.toFixed(4)} cap=$${XAI_SPEND_CAP_USD.toFixed(2)} photos=${inputs.length}`);
      const labels = files.map((_, index) => vision?.photos.find((photo) => photo.index === index + 1));
      const choice = choosePair(
        labels.map((label) => ({ label: label?.label || "other", flags: label?.flags || [], boxes: label?.boxes || [] })),
        vision?.pair || null,
      );
      if (!choice || !pairAccepted(choice.confidence, choice.reason)) {
        mark(row.pin_key);
        continue;
      }
      const before = await blurRegions(files[choice.beforeIndex], labels[choice.beforeIndex]?.boxes || []);
      const after = await blurRegions(files[choice.afterIndex], labels[choice.afterIndex]?.boxes || []);
      const composite = await renderBeforeAfter(before, after);
      const key = `previews/${crypto.randomUUID()}.jpg`;
      await putStoredObject(key, composite.buffer, "image/jpeg");
      mark(row.pin_key, key);
      previews += 1;
    } catch (error) {
      console.error(`pin vision skipped: ${error instanceof Error ? error.message : "failed"}`);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  }
  const spent = visionSpendUsd();
  console.log(`pin vision done examined=${examined} previews=${previews} spend=$${spent.toFixed(4)} stopped=${stopped}`);
  return { examined, previews, spendUsd: spent, stopped };
}
