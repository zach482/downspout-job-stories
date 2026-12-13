import crypto from "crypto";
import { getDb } from "./db";
import { suggestJobId } from "./review-match";

export type GoogleReviewDraft = {
  googleReviewId: string;
  source: "places" | "business_profile";
  authorName: string;
  authorUri: string;
  reviewUri: string;
  rating: number;
  text: string;
  ownerReply: string;
  publishedAt: string | null;
};

type GoogleReviewRow = {
  id: string;
  google_review_id: string;
  source: string;
  author_name: string;
  author_uri: string;
  review_uri: string;
  rating: number;
  text: string;
  owner_reply: string;
  published_at: string | null;
  match_status: string;
  suggested_job_id: string | null;
  job_id: string | null;
};

const STAR: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

export function gbpAuthorName(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "Google reviewer";
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}

export function parsePlacesPayload(data: unknown): { mapsUri: string; reviews: GoogleReviewDraft[] } {
  const record = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const mapsUri = typeof record.googleMapsUri === "string" ? record.googleMapsUri : "";
  const reviews = Array.isArray(record.reviews) ? record.reviews : [];
  return {
    mapsUri,
    reviews: reviews.slice(0, 5).map((item, index) => {
      const review = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
      const author = (review.authorAttribution && typeof review.authorAttribution === "object"
        ? review.authorAttribution
        : {}) as Record<string, unknown>;
      const textObj = (review.originalText && typeof review.originalText === "object" ? review.originalText : review.text) as
        | Record<string, unknown>
        | undefined;
      const text = typeof textObj?.text === "string" ? textObj.text : typeof review.text === "string" ? review.text : "";
      const id = typeof review.name === "string" ? review.name : `places-${index}-${text.slice(0, 24)}`;
      return {
        googleReviewId: id,
        source: "places" as const,
        authorName: typeof author.displayName === "string" ? author.displayName : "Google reviewer",
        authorUri: typeof author.uri === "string" ? author.uri : "",
        reviewUri: typeof review.googleMapsUri === "string" ? review.googleMapsUri : mapsUri,
        rating: Number(review.rating) || 0,
        text,
        ownerReply: "",
        publishedAt: typeof review.publishTime === "string" ? review.publishTime : null,
      };
    }).filter((review) => review.rating > 0 && review.text),
  };
}

export function parseGbpReviews(data: unknown): GoogleReviewDraft[] {
  const record = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const reviews = Array.isArray(record.reviews) ? record.reviews : [];
  return reviews.map((item) => {
    const review = item as Record<string, unknown>;
    const reviewer = (review.reviewer && typeof review.reviewer === "object" ? review.reviewer : {}) as Record<string, unknown>;
    const reply = (review.reviewReply && typeof review.reviewReply === "object" ? review.reviewReply : {}) as Record<string, unknown>;
    const display = typeof reviewer.displayName === "string" ? reviewer.displayName : "";
    const rating = typeof review.starRating === "string" ? STAR[review.starRating] || 0 : Number(review.starRating) || 0;
    return {
      googleReviewId: String(review.reviewId || review.name || ""),
      source: "business_profile" as const,
      authorName: gbpAuthorName(display),
      authorUri: "",
      reviewUri: typeof review.reviewReply === "string" ? "" : "",
      rating,
      text: typeof review.comment === "string" ? review.comment : "",
      ownerReply: typeof reply.comment === "string" ? reply.comment : "",
      publishedAt: typeof review.createTime === "string" ? review.createTime : null,
    };
  }).filter((review) => review.googleReviewId && review.rating > 0 && review.text);
}

function upsertReview(review: GoogleReviewDraft): void {
  const db = getDb();
  const now = new Date().toISOString();
  const existing = db.prepare(`SELECT id, match_status, job_id FROM google_reviews WHERE google_review_id = ?`).get(review.googleReviewId) as
    | { id: string; match_status: string; job_id: string | null }
    | undefined;
  if (existing?.match_status === "confirmed") {
    db.prepare(
      `UPDATE google_reviews SET text = ?, rating = ?, owner_reply = ?, author_uri = ?, review_uri = ?, published_at = ?, updated_at = ? WHERE id = ?`,
    ).run(review.text, review.rating, review.ownerReply, review.authorUri, review.reviewUri, review.publishedAt, now, existing.id);
    return;
  }
  const jobs = db.prepare(`SELECT id, customer_initials AS initials, completed_at AS completedAt FROM jobs WHERE customer_initials != ''`).all() as {
    id: string;
    initials: string;
    completedAt: string | null;
  }[];
  const suggested = suggestJobId({ authorName: review.authorName, publishedAt: review.publishedAt }, jobs);
  if (existing) {
    db.prepare(
      `UPDATE google_reviews SET author_name = ?, author_uri = ?, review_uri = ?, rating = ?, text = ?, owner_reply = ?, published_at = ?,
        match_status = ?, suggested_job_id = ?, updated_at = ? WHERE id = ?`,
    ).run(
      review.authorName,
      review.authorUri,
      review.reviewUri,
      review.rating,
      review.text,
      review.ownerReply,
      review.publishedAt,
      suggested ? "suggested" : "unmatched",
      suggested,
      now,
      existing.id,
    );
    return;
  }
  db.prepare(
    `INSERT INTO google_reviews (
      id, google_review_id, source, author_name, author_uri, review_uri, rating, text, owner_reply, published_at,
      match_status, suggested_job_id, job_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
  ).run(
    crypto.randomUUID(),
    review.googleReviewId,
    review.source,
    review.authorName,
    review.authorUri,
    review.reviewUri,
    review.rating,
    review.text,
    review.ownerReply,
    review.publishedAt,
    suggested ? "suggested" : "unmatched",
    suggested,
    now,
    now,
  );
}

export async function fetchPlacesReviews(): Promise<GoogleReviewDraft[]> {
  const key = process.env.GOOGLE_PLACES_API_KEY?.trim();
  const placeId = process.env.GOOGLE_PLACE_ID?.trim();
  if (!key || !placeId) return [];
  const response = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
    headers: {
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": "reviews,googleMapsUri,rating,userRatingCount",
    },
  });
  if (!response.ok) throw new Error(`Google Places request failed (${response.status})`);
  return parsePlacesPayload(await response.json()).reviews;
}

async function refreshAccessToken(): Promise<string | null> {
  const refresh = getDb().prepare(`SELECT value FROM settings WHERE key = 'google_refresh_token'`).get() as { value: string } | undefined;
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  if (!refresh?.value || !clientId || !clientSecret) return null;
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refresh.value,
    grant_type: "refresh_token",
  });
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) throw new Error(`Google token refresh failed (${response.status})`);
  const data = (await response.json()) as { access_token?: string };
  return data.access_token || null;
}

export async function fetchBusinessProfileReviews(accessToken: string): Promise<GoogleReviewDraft[]> {
  const accountsResponse = await fetch("https://mybusinessaccountmanagement.googleapis.com/v1/accounts", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!accountsResponse.ok) throw new Error(`Google Business Profile accounts failed (${accountsResponse.status})`);
  const accounts = (await accountsResponse.json()) as { accounts?: { name: string }[] };
  const collected: GoogleReviewDraft[] = [];
  for (const account of accounts.accounts || []) {
    const locationsResponse = await fetch(
      `https://mybusinessbusinessinformation.googleapis.com/v1/${account.name}/locations?readMask=name,title`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!locationsResponse.ok) continue;
    const locations = (await locationsResponse.json()) as { locations?: { name: string }[] };
    for (const location of locations.locations || []) {
      const reviewsResponse = await fetch(`https://mybusiness.googleapis.com/v4/${location.name}/reviews`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!reviewsResponse.ok) continue;
      collected.push(...parseGbpReviews(await reviewsResponse.json()));
    }
  }
  return collected;
}

export async function syncGoogleReviews(): Promise<{ imported: number; source: string }> {
  const imported: GoogleReviewDraft[] = [];
  const token = await refreshAccessToken().catch(() => null);
  if (token) {
    const gbp = await fetchBusinessProfileReviews(token);
    imported.push(...gbp);
  }
  if (!imported.length) {
    imported.push(...(await fetchPlacesReviews()));
  }
  for (const review of imported) upsertReview(review);
  return { imported: imported.length, source: token && imported.length ? "business_profile" : imported.length ? "places" : "none" };
}

export function listGoogleReviewAdmin(): GoogleReviewRow[] {
  return getDb().prepare(`SELECT * FROM google_reviews ORDER BY published_at DESC`).all() as GoogleReviewRow[];
}

export function confirmGoogleReview(id: string, jobId: string | null): void {
  const now = new Date().toISOString();
  if (!jobId) {
    getDb()
      .prepare(`UPDATE google_reviews SET match_status = 'unmatched', job_id = NULL, suggested_job_id = NULL, updated_at = ? WHERE id = ?`)
      .run(now, id);
    return;
  }
  getDb()
    .prepare(`UPDATE google_reviews SET match_status = 'confirmed', job_id = ?, updated_at = ? WHERE id = ?`)
    .run(jobId, now, id);
}

export function googleOauthConfigured(): boolean {
  return Boolean(process.env.GOOGLE_OAUTH_CLIENT_ID && process.env.GOOGLE_OAUTH_CLIENT_SECRET);
}

export function googleConnected(): boolean {
  const row = getDb().prepare(`SELECT value FROM settings WHERE key = 'google_refresh_token'`).get() as { value: string } | undefined;
  return Boolean(row?.value);
}

export function storeGoogleRefreshToken(token: string): void {
  getDb()
    .prepare(`INSERT INTO settings (key, value) VALUES ('google_refresh_token', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
    .run(token);
}

export function realGoogleReviewCount(): number {
  const row = getDb().prepare(`SELECT COUNT(*) AS c FROM google_reviews`).get() as { c: number };
  return row.c;
}

export function confirmedReviewsForJobs(jobIds: string[]): Map<string, GoogleReviewRow[]> {
  const grouped = new Map<string, GoogleReviewRow[]>();
  if (!jobIds.length) return grouped;
  const placeholders = jobIds.map(() => "?").join(",");
  const rows = getDb()
    .prepare(
      `SELECT * FROM google_reviews WHERE match_status = 'confirmed' AND job_id IN (${placeholders}) ORDER BY published_at DESC`,
    )
    .all(...jobIds) as GoogleReviewRow[];
  for (const row of rows) {
    if (!row.job_id) continue;
    const list = grouped.get(row.job_id) || [];
    list.push(row);
    grouped.set(row.job_id, list);
  }
  return grouped;
}

export function unmatchedGoogleReviews(): GoogleReviewRow[] {
  return getDb()
    .prepare(`SELECT * FROM google_reviews WHERE match_status != 'confirmed' ORDER BY published_at DESC LIMIT 12`)
    .all() as GoogleReviewRow[];
}
