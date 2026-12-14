import { listGoogleReviewAdmin } from "@/lib/google-reviews";
import { ensureReady } from "@/lib/ready";
import { ReviewMatches } from "@/components/admin/review-matches";

export const dynamic = "force-dynamic";

export default async function ReviewsPage() {
  await ensureReady();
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
  return (
    <>
      <p className="kicker">Google</p>
      <h1 className="display" style={{ marginTop: 0 }}>
        Review matches
      </h1>
      <p className="help">
        Suggestions use initials and a date near the job. Confirming attaches the review to that story. The customer’s full name from Housecall Pro is never stored.
      </p>
      <ReviewMatches reviews={reviews} />
    </>
  );
}
