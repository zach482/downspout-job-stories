import { isAdminRequest } from "@/lib/auth";
import { json, unauthorized } from "@/lib/http";
import { approveHighConfidence, latestVisionRun, runVisionBackfill } from "@/lib/pairing";
import { ensureReady } from "@/lib/ready";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  await ensureReady();
  if (!isAdminRequest(req)) return unauthorized();
  return json({ run: latestVisionRun() });
}

export async function POST(req: Request) {
  await ensureReady();
  if (!isAdminRequest(req)) return unauthorized();
  const body = (await req.json().catch(() => ({}))) as { action?: string };
  if (body.action === "approve-high") {
    const result = await approveHighConfidence();
    return json(result);
  }
  if (body.action === "backfill") {
    const result = await runVisionBackfill();
    return json(result);
  }
  return json({ error: "Unknown vision action" }, 400);
}
