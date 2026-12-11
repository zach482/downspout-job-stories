import { isAdminRequest } from "@/lib/auth";
import { json, unauthorized } from "@/lib/http";
import { ensureReady } from "@/lib/ready";
import { kickoffBackfill, latestSyncRun, syncInProgress } from "@/lib/sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  await ensureReady();
  if (!isAdminRequest(req)) return unauthorized();
  return json({ run: latestSyncRun(), running: syncInProgress(), configured: Boolean(process.env.HOUSECALL_PRO_API_KEY) });
}

export async function POST(req: Request) {
  await ensureReady();
  if (!isAdminRequest(req)) return unauthorized();
  const result = kickoffBackfill("admin");
  if (!result.ok) return json({ error: result.error }, 400);
  return json({ started: !result.alreadyRunning, alreadyRunning: Boolean(result.alreadyRunning), run: latestSyncRun() });
}
