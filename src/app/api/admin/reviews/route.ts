import { isAdminRequest } from "@/lib/auth";
import { confirmGoogleReview, listGoogleReviewAdmin } from "@/lib/google-reviews";
import { json, unauthorized } from "@/lib/http";
import { ensureReady } from "@/lib/ready";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  await ensureReady();
  if (!isAdminRequest(req)) return unauthorized();
  const reviews = listGoogleReviewAdmin().map((review) => ({
    id: review.id,
    authorName: review.author_name,
    rating: review.rating,
    text: review.text,
    publishedAt: review.published_at,
    matchStatus: review.match_status,
    suggestedJobId: review.suggested_job_id,
    jobId: review.job_id,
    source: review.source,
  }));
  return json({ reviews });
}

export async function POST(req: Request) {
  await ensureReady();
  if (!isAdminRequest(req)) return unauthorized();
  const body = (await req.json()) as { id?: string; jobId?: string | null };
  if (!body.id) return json({ error: "Missing review id" }, 400);
  confirmGoogleReview(body.id, body.jobId || null);
  return json({ ok: true });
}
