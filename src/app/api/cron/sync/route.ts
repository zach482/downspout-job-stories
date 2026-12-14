import crypto from "crypto";
import { json } from "@/lib/http";
import { ensureReady } from "@/lib/ready";
import { syncGoogleReviews } from "@/lib/google-reviews";
import { kickoffBackfill, latestSyncRun } from "@/lib/sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const header = req.headers.get("authorization") || "";
  const given = header.replace(/^Bearer\s+/i, "");
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(secret).digest();
  return crypto.timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  if (!authorized(req)) return json({ error: "Unauthorized" }, 401);
  await ensureReady();
  const result = process.env.HOUSECALL_PRO_API_KEY ? kickoffBackfill("cron") : { ok: true, alreadyRunning: false };
  if (!result.ok) return json({ error: result.error }, 400);
  const reviews = await syncGoogleReviews().catch((error: unknown) => ({
    imported: 0,
    source: "error",
    error: error instanceof Error ? error.message : "Google sync failed",
  }));
  return json({
    started: !result.alreadyRunning,
    alreadyRunning: Boolean(result.alreadyRunning),
    run: latestSyncRun(),
    reviews,
  });
}
