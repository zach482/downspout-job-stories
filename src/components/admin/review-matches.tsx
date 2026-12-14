"use client";

import { useState } from "react";

type Review = {
  id: string;
  authorName: string;
  rating: number;
  text: string;
  publishedAt: string | null;
  matchStatus: string;
  suggestedJobId: string | null;
  jobId: string | null;
  source: string;
};

export function ReviewMatches({ reviews }: { reviews: Review[] }) {
  const [items, setItems] = useState(reviews);
  const [message, setMessage] = useState("");

  async function confirm(id: string, jobId: string | null) {
    const response = await fetch("/api/admin/reviews", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, jobId }),
    });
    if (!response.ok) {
      setMessage("Could not update that match.");
      return;
    }
    setItems((current) =>
      current.map((item) =>
        item.id === id ? { ...item, matchStatus: jobId ? "confirmed" : "unmatched", jobId } : item,
      ),
    );
  }

  if (!items.length) return <p>No Google reviews synced yet.</p>;
  return (
    <div className="queue">
      {message ? <p className="error">{message}</p> : null}
      {items.map((review) => (
        <article className="queue-item" key={review.id} style={{ gridTemplateColumns: "1fr" }}>
          <div>
            <div className="meta">
              {review.source} · {review.matchStatus} · {"★".repeat(review.rating)}
            </div>
            <h3>{review.authorName}</h3>
            <p>{review.text}</p>
            <div className="actions">
              {review.suggestedJobId && review.matchStatus !== "confirmed" ? (
                <button type="button" className="primary" onClick={() => confirm(review.id, review.suggestedJobId)}>
                  Confirm suggested job
                </button>
              ) : null}
              {review.matchStatus === "confirmed" ? (
                <button type="button" className="ghost" onClick={() => confirm(review.id, null)}>
                  Unmatch
                </button>
              ) : null}
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
