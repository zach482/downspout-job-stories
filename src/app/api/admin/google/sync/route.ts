import { isAdminRequest } from "@/lib/auth";
import { syncGoogleReviews } from "@/lib/google-reviews";
import { json, unauthorized } from "@/lib/http";
import { ensureReady } from "@/lib/ready";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  await ensureReady();
  if (!isAdminRequest(req)) return unauthorized();
  try {
    const result = await syncGoogleReviews();
    return json(result);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Google sync failed" }, 502);
  }
}
