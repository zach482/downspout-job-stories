import crypto from "crypto";
import { getDb } from "./db";
import { deleteStoredObject } from "./storage";
import { getSettings } from "./settings";
import { confirmedReviewsForJobs } from "./google-reviews";
import { addressFingerprint, resolvePublicPin } from "./privacy";
import { matchKeysFromCustomer, publicAuthorInitials } from "./review-match";
import { listJobPins, listNearbyPins, TAKEDOWN_SLUG, type NearbyPin, type PublicJobPin } from "./job-pins";
import { guessServiceWithGrok, resolveServiceRules, serviceLabel, slugHasEquipmentName, titleFromServices, type HubSlug } from "./service-resolve";
import { PROJECT_SERVICES, completedStatus, primaryService, serviceMatches, serviceSlug } from "./services";
import { excerpt, locationLabel, looksLikeStreet, normalizeState, normalizeZip, scrubText, slugify } from "./text";
import { townByZip } from "./towns";
import { customerSecrets, parseCoord, type HcpJob } from "./hcp";

export type PhotoRole = "before" | "after" | "general";
export type JobStatus = "draft" | "published" | "hidden";

export type JobRow = {
  id: string;
  hcp_job_id: string | null;
  address_fingerprint: string | null;
  title: string;
  description: string;
  completed_at: string | null;
  town: string;
  town_slug: string;
  neighborhood: string;
  state: string;
  zip: string;
  exact_lat: number | null;
  exact_lng: number | null;
  pin_mode: "offset" | "town_center";
  status: JobStatus;
  is_showcase: number;
  service_labels: string;
  hcp_job_type: string | null;
  hcp_tags: string;
  slug: string;
  curated: number;
  source: string;
  customer_initials: string;
  customer_name_hash: string;
  summary: string;
  summary_status: string;
  compare_mode: string;
  pair_before_id: string | null;
  pair_after_id: string | null;
  pair_hero_id: string | null;
  pair_confidence: number | null;
  pair_reason: string;
  vision_status: string;
  vision_model: string;
  vision_cost_usd: number | null;
  vision_error: string;
  created_at: string;
  updated_at: string;
};

export type PhotoRow = {
  id: string;
  job_id: string;
  storage_key: string;
  is_cover: number;
  role: PhotoRole;
  sort_order: number;
  hcp_attachment_id: string | null;
  width: number | null;
  height: number | null;
  alt: string;
  content_hash: string;
  captured_at: string | null;
  suggested_role: string;
  suggestion_reason: string;
  role_confirmed: number;
  hidden: number;
  review_flag: string;
  vision_label: string;
  vision_boxes: string;
  asset_kind: string;
  created_at: string;
};

export type ReviewRow = {
  id: string;
  job_id: string;
  reviewer_name: string;
  rating: number;
  text: string;
  owner_response: string;
  source: string;
  created_at: string;
  updated_at: string;
};

export type PublicPhoto = {
  id: string;
  url: string;
  isCover: boolean;
  role: PhotoRole;
  sortOrder: number;
  alt: string;
  width: number | null;
  height: number | null;
};

export type PublicReview = {
  reviewerName: string;
  rating: number;
  text: string;
  ownerResponse: string;
  source: string;
  authorUrl?: string;
  reviewUrl?: string;
  realGoogle?: boolean;
};

export type PublicCard = {
  id: string;
  slug: string;
  href: string;
  title: string;
  excerpt: string;
  completedAt: string | null;
  completedLabel: string;
  town: string;
  townSlug: string;
  neighborhood: string;
  state: string;
  zip: string;
  locationLabel: string;
  serviceLabels: string[];
  isShowcase: boolean;
  coverUrl: string | null;
  coverAlt: string;
  rating: number | null;
  reviewCount: number;
};

export type PublicJob = PublicCard & {
  description: string;
  photos: PublicPhoto[];
  reviews: PublicReview[];
  compareMode: "slider" | "pair" | "single";
};

export type MapPin = {
  id: string;
  lat: number;
  lng: number;
  town: string;
  townSlug: string;
  locationLabel: string;
  jobCount: number;
  jobs: PublicCard[];
};

export type AdminPhoto = {
  id: string;
  url: string;
  isCover: boolean;
  role: PhotoRole;
  sortOrder: number;
  alt: string;
  width: number | null;
  height: number | null;
  suggestedRole: string;
  suggestionReason: string;
  roleConfirmed: boolean;
  hidden: boolean;
  reviewFlag: string;
  capturedAt: string | null;
};

export type AdminReview = PublicReview & { id: string };

export type AdminJob = {
  id: string;
  hcpJobId: string | null;
  title: string;
  description: string;
  completedAt: string | null;
  completedLabel: string;
  town: string;
  townSlug: string;
  neighborhood: string;
  state: string;
  zip: string;
  locationLabel: string;
  pinMode: "offset" | "town_center";
  hasCoordinates: boolean;
  publicPin: { lat: number; lng: number } | null;
  status: JobStatus;
  isShowcase: boolean;
  serviceLabels: string[];
  hcpJobType: string | null;
  hcpTags: string[];
  slug: string;
  curated: boolean;
  source: string;
  href: string;
  summary: string;
  summaryStatus: string;
  photos: AdminPhoto[];
  reviews: AdminReview[];
  pairConfidence: number | null;
  pairReason: string;
  visionStatus: string;
  beforeAfterUrl: string | null;
  socialUrl: string | null;
};

export class ValidationError extends Error {}

export type MappedJob = {
  hcpJobId: string;
  title: string;
  description: string;
  completedAt: string | null;
  town: string;
  townSlug: string;
  state: string;
  zip: string;
  exactLat: number | null;
  exactLng: number | null;
  fingerprint: string | null;
  serviceLabels: string[];
  hcpJobType: string | null;
  hcpTags: string[];
  completed: boolean;
  customerInitials: string;
  customerNameHash: string;
};

function takedownOnlyLabels(labels: string[]): boolean {
  const specific = labels.filter((label) => label !== "Residential" && label !== "Commercial");
  return specific.length > 0 && specific.every((label) => serviceSlug(label) === TAKEDOWN_SLUG);
}

function labelsOf(row: JobRow): string[] {
  try {
    const parsed = JSON.parse(row.service_labels) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function tagsOf(row: JobRow): string[] {
  try {
    const parsed = JSON.parse(row.hcp_tags) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export function mapHcpJob(job: HcpJob): MappedJob | null {
  if (!job?.id) return null;
  const city = (job.address?.city || "").trim();
  const town = city || "Rhode Island";
  const state = normalizeState(job.address?.state);
  const zip = normalizeZip(job.address?.zip);
  const hcpJobType = job.job_fields?.job_type?.name?.trim() || null;
  const hcpTags = (job.tags || []).map((tag) => tag.trim()).filter(Boolean);
  const resolved = resolveServiceRules({ jobType: hcpJobType || "", tags: hcpTags });
  const serviceLabels = resolved.slugs.map(serviceLabel);
  const title = scrubText(titleFromServices(resolved.slugs, town), customerSecrets(job)).slice(0, 140) || titleFromServices(resolved.slugs, town);
  const description = scrubText(job.description || "", customerSecrets(job)).slice(0, 5000);
  const lat = parseCoord(job.address?.latitude ?? job.address?.lat ?? job.latitude);
  const lng = parseCoord(job.address?.longitude ?? job.address?.lng ?? job.longitude);
  const exactLat = lat != null && Math.abs(lat) <= 90 ? lat : null;
  const exactLng = lng != null && Math.abs(lng) <= 180 ? lng : null;
  const keys = matchKeysFromCustomer(job.customer);
  return {
    hcpJobId: job.id,
    title,
    description,
    completedAt:
      job.work_timestamps?.completed_at || job.schedule?.scheduled_end || job.updated_at || job.created_at || null,
    town,
    townSlug: slugify(town),
    state,
    zip,
    exactLat,
    exactLng,
    fingerprint: addressFingerprint({
      street: job.address?.street,
      street2: job.address?.street_line_2,
      city: town,
      zip,
    }),
    serviceLabels,
    hcpJobType,
    hcpTags,
    completed: completedStatus(job.work_status),
    customerInitials: keys.initials,
    customerNameHash: keys.nameHash,
  };
}

function completedLabel(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "America/New_York",
  }).format(date);
}

function mediaUrl(base: string, id: string): string {
  return `${base.replace(/\/$/, "")}/api/media/${id}`;
}

function loadPhotos(jobIds: string[]): Map<string, PhotoRow[]> {
  const grouped = new Map<string, PhotoRow[]>();
  if (!jobIds.length) return grouped;
  const db = getDb();
  const placeholders = jobIds.map(() => "?").join(",");
  const rows = db
    .prepare(`SELECT * FROM photos WHERE job_id IN (${placeholders}) ORDER BY sort_order ASC, created_at ASC`)
    .all(...jobIds) as PhotoRow[];
  for (const row of rows) {
    const list = grouped.get(row.job_id) || [];
    list.push(row);
    grouped.set(row.job_id, list);
  }
  return grouped;
}

function loadReviews(jobIds: string[]): Map<string, ReviewRow[]> {
  const grouped = new Map<string, ReviewRow[]>();
  if (!jobIds.length) return grouped;
  const db = getDb();
  const placeholders = jobIds.map(() => "?").join(",");
  const rows = db
    .prepare(`SELECT * FROM reviews WHERE job_id IN (${placeholders}) ORDER BY created_at ASC`)
    .all(...jobIds) as ReviewRow[];
  for (const row of rows) {
    const list = grouped.get(row.job_id) || [];
    list.push(row);
    grouped.set(row.job_id, list);
  }
  return grouped;
}

function combinedReviews(row: JobRow, reviews: ReviewRow[]): PublicReview[] {
  const google = (confirmedReviewsForJobs([row.id]).get(row.id) || []).map((review) => ({
    reviewerName: review.author_name,
    rating: review.rating,
    text: review.text,
    ownerResponse: review.owner_reply,
    source: "google",
    authorUrl: review.author_uri || undefined,
    reviewUrl: review.review_uri || undefined,
    realGoogle: true as const,
  }));
  return [...google, ...reviews.map(toReview)];
}

function publicText(row: JobRow): string {
  if (row.summary_status === "approved" && row.summary.trim()) return row.summary;
  return row.description;
}

function toReview(row: ReviewRow): PublicReview {
  return {
    reviewerName: row.reviewer_name,
    rating: row.rating,
    text: row.text,
    ownerResponse: row.owner_response,
    source: row.source,
    realGoogle: false,
  };
}

function ratingOf(reviews: PublicReview[]): number | null {
  if (!reviews.length) return null;
  const avg = reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length;
  return Math.round(avg * 10) / 10;
}

function coverOf(photos: PhotoRow[]): PhotoRow | null {
  return photos.find((photo) => photo.is_cover) || photos[0] || null;
}

function isSourcePhoto(photo: PhotoRow): boolean {
  return !photo.asset_kind;
}

function publicPhotos(photos: PhotoRow[]): PhotoRow[] {
  return photos.filter((photo) => isSourcePhoto(photo) && photo.hidden !== 1 && photo.role_confirmed === 1);
}

export function toPublicCard(row: JobRow, photos: PhotoRow[], reviews: ReviewRow[], base: string): PublicCard {
  const visible = publicPhotos(photos);
  const publicReviews = combinedReviews(row, reviews);
  const cover = coverOf(visible);
  const serviceLabels = labelsOf(row);
  const text = publicText(row);
  return {
    id: row.id,
    slug: row.slug,
    href: `${base.replace(/\/$/, "")}/jobs/${row.town_slug}/${row.slug}`,
    title: row.title,
    excerpt: excerpt(text),
    completedAt: row.completed_at,
    completedLabel: completedLabel(row.completed_at),
    town: row.town,
    townSlug: row.town_slug,
    neighborhood: row.neighborhood,
    state: row.state,
    zip: row.zip,
    locationLabel: locationLabel(row),
    serviceLabels,
    isShowcase: row.is_showcase === 1,
    coverUrl: cover ? mediaUrl(base, cover.id) : null,
    coverAlt: cover?.alt || excerpt(text, 120) || row.title,
    rating: ratingOf(publicReviews),
    reviewCount: publicReviews.length,
  };
}

export function toPublicJob(row: JobRow, photos: PhotoRow[], reviews: ReviewRow[], base: string): PublicJob {
  const card = toPublicCard(row, photos, reviews, base);
  const text = publicText(row);
  return {
    ...card,
    description: text,
    photos: publicPhotos(photos).map((photo) => ({
      id: photo.id,
      url: mediaUrl(base, photo.id),
      isCover: photo.is_cover === 1,
      role: photo.role,
      sortOrder: photo.sort_order,
      alt: row.summary_status === "approved" && row.summary.trim() ? excerpt(text, 140) : photo.alt,
      width: photo.width,
      height: photo.height,
    })),
    reviews: combinedReviews(row, reviews),
    compareMode: row.compare_mode === "pair" ? "pair" : row.compare_mode === "single" ? "single" : "slider",
  };
}

function publishedRows(): JobRow[] {
  return getDb()
    .prepare(
      `SELECT * FROM jobs WHERE status = 'published' ORDER BY is_showcase DESC, completed_at DESC, created_at DESC`,
    )
    .all() as JobRow[];
}

function matchesTown(row: JobRow, town: string | undefined): boolean {
  if (!town) return true;
  const needle = town.trim().toLowerCase();
  return row.town_slug === slugify(needle) || row.town.toLowerCase() === needle || row.town_slug === needle;
}

function matchesService(row: JobRow, service: string | undefined): boolean {
  return serviceMatches(labelsOf(row), service);
}

export function listPublicCards(options: {
  base: string;
  town?: string;
  service?: string;
  limit?: number;
  showcaseOnly?: boolean;
}): PublicCard[] {
  const rows = publishedRows().filter((row) => {
    if (options.showcaseOnly && !row.is_showcase) return false;
    return matchesTown(row, options.town) && matchesService(row, options.service);
  });
  const limited = rows.slice(0, options.limit ?? rows.length);
  const photoMap = loadPhotos(limited.map((row) => row.id));
  const reviewMap = loadReviews(limited.map((row) => row.id));
  return limited.map((row) => toPublicCard(row, photoMap.get(row.id) || [], reviewMap.get(row.id) || [], options.base));
}

export function listMapPins(options: { base: string; town?: string; service?: string }): {
  pins: MapPin[];
  jobPins: PublicJobPin[];
  nearbyPins: NearbyPin[];
  towns: { slug: string; name: string }[];
  services: { slug: string; label: string }[];
  maxZoom: number;
} {
  const settings = getSettings();
  const rows = publishedRows()
    .filter((row) => matchesTown(row, options.town) && matchesService(row, options.service))
    .slice(0, 2000);
  const photoMap = loadPhotos(rows.map((row) => row.id));
  const reviewMap = loadReviews(rows.map((row) => row.id));

  const groups = new Map<string, JobRow[]>();
  for (const row of rows) {
    if (takedownOnlyLabels(labelsOf(row))) continue;
    const key =
      row.pin_mode === "town_center"
        ? `town:${row.town_slug}:${row.address_fingerprint || row.id}`
        : `offset:${row.address_fingerprint || `job:${row.id}`}`;
    const list = groups.get(key) || [];
    list.push(row);
    groups.set(key, list);
  }

  const pins: MapPin[] = [];
  for (const [key, group] of groups) {
    const ordered = [...group].sort((a, b) => a.id.localeCompare(b.id));
    const anchor = ordered.find((row) => row.exact_lat != null && row.exact_lng != null) || ordered[0];
    const pin = resolvePublicPin(
      {
        id: anchor.id,
        addressFingerprint: anchor.address_fingerprint,
        exactLat: anchor.exact_lat,
        exactLng: anchor.exact_lng,
        town: anchor.town,
        state: anchor.state,
        pinMode: anchor.pin_mode,
      },
      settings.privacyOffsetFeet,
    );
    if (!pin) continue;
    const jobs = ordered
      .sort((a, b) => (b.completed_at || "").localeCompare(a.completed_at || ""))
      .map((row) => {
        const card = toPublicCard(row, photoMap.get(row.id) || [], reviewMap.get(row.id) || [], options.base);
        card.serviceLabels = card.serviceLabels.filter((label) => serviceSlug(label) !== TAKEDOWN_SLUG);
        return card;
      });
    if (!jobs.length) continue;
    const labelSource = ordered.find((row) => row.neighborhood) || ordered[0];
    pins.push({
      id: `pin_${crypto.createHash("sha256").update(key).digest("hex").slice(0, 16)}`,
      lat: pin.lat,
      lng: pin.lng,
      town: labelSource.town,
      townSlug: labelSource.town_slug,
      locationLabel: locationLabel(labelSource),
      jobCount: jobs.length,
      jobs,
    });
  }

  const jobPins = listJobPins({ base: options.base, town: options.town, service: options.service });
  const nearbyPins = listNearbyPins({ town: options.town, service: options.service });
  const towns = new Map<string, string>();
  const services = new Map<string, string>();
  for (const row of publishedRows()) {
    towns.set(row.town_slug, row.town);
    for (const label of labelsOf(row)) {
      if (serviceSlug(label) === TAKEDOWN_SLUG) continue;
      services.set(serviceSlug(label), label);
    }
  }
  for (const pin of jobPins) {
    towns.set(slugify(pin.town), pin.town);
    services.set(pin.service, pin.serviceLabel);
  }

  return {
    pins,
    jobPins,
    nearbyPins,
    towns: [...towns.entries()]
      .map(([slug, name]) => ({ slug, name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    services: [...services.entries()]
      .map(([slug, label]) => ({ slug, label }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    maxZoom: settings.maxZoom,
  };
}

export function searchPublic(query: string, base: string, limit = 24): PublicCard[] {
  const q = query.trim();
  if (q.length < 2) return [];
  const rows = publishedRows();
  let matched: JobRow[];
  if (/^\d{5}$/.test(q)) {
    matched = rows.filter((row) => row.zip === q);
    if (!matched.length) {
      const town = townByZip(q);
      if (town) {
        matched = rows.filter((row) => row.town.toLowerCase() === town.name.toLowerCase() && row.state === town.state);
      }
    }
  } else {
    const needle = q.toLowerCase();
    const slug = slugify(q);
    matched = rows.filter(
      (row) =>
        row.town.toLowerCase().includes(needle) ||
        row.neighborhood.toLowerCase().includes(needle) ||
        row.town_slug === slug ||
        row.zip.startsWith(needle),
    );
  }
  matched.sort((a, b) => (b.completed_at || "").localeCompare(a.completed_at || ""));
  const limited = matched.slice(0, limit);
  const photoMap = loadPhotos(limited.map((row) => row.id));
  const reviewMap = loadReviews(limited.map((row) => row.id));
  return limited.map((row) => toPublicCard(row, photoMap.get(row.id) || [], reviewMap.get(row.id) || [], base));
}

export function getPublishedJob(townSlug: string, jobSlug: string, base: string): PublicJob | null {
  const row = getDb()
    .prepare(`SELECT * FROM jobs WHERE town_slug = ? AND slug = ? AND status = 'published'`)
    .get(townSlug, jobSlug) as JobRow | undefined;
  if (!row) return null;
  const photos = loadPhotos([row.id]).get(row.id) || [];
  const reviews = loadReviews([row.id]).get(row.id) || [];
  return toPublicJob(row, photos, reviews, base);
}

export function getPublishedPin(townSlug: string, jobSlug: string): { lat: number; lng: number } | null {
  const row = getDb()
    .prepare(`SELECT * FROM jobs WHERE town_slug = ? AND slug = ? AND status = 'published'`)
    .get(townSlug, jobSlug) as JobRow | undefined;
  if (!row) return null;
  const settings = getSettings();
  return resolvePublicPin(
    {
      id: row.id,
      addressFingerprint: row.address_fingerprint,
      exactLat: row.exact_lat,
      exactLng: row.exact_lng,
      town: row.town,
      state: row.state,
      pinMode: row.pin_mode,
    },
    settings.privacyOffsetFeet,
  );
}

export function getPublishedStory(id: string, base: string): PublicJob | null {
  const row = getDb().prepare(`SELECT * FROM jobs WHERE id = ? AND status = 'published'`).get(id) as JobRow | undefined;
  if (!row) return null;
  return toPublicJob(row, loadPhotos([row.id]).get(row.id) || [], loadReviews([row.id]).get(row.id) || [], base);
}

export function listSitemapJobs(): { townSlug: string; slug: string; updatedAt: string }[] {
  return (
    getDb().prepare(`SELECT town_slug AS townSlug, slug, updated_at AS updatedAt FROM jobs WHERE status = 'published'`)
      .all() as { townSlug: string; slug: string; updatedAt: string }[]
  );
}

export function listTowns(): { slug: string; name: string; state: string; count: number }[] {
  const rows = getDb()
    .prepare(
      `SELECT town_slug AS slug, town AS name, state, COUNT(*) AS count
       FROM jobs WHERE status = 'published'
       GROUP BY town_slug, town, state
       ORDER BY town COLLATE NOCASE`,
    )
    .all() as { slug: string; name: string; state: string; count: number }[];
  return rows;
}

export function relatedJobs(townSlug: string, exceptId: string, base: string, limit = 3): PublicCard[] {
  return listPublicCards({ base, town: townSlug }).filter((job) => job.id !== exceptId).slice(0, limit);
}

export function statusCounts(): Record<JobStatus, number> {
  const rows = getDb().prepare(`SELECT status, COUNT(*) AS count FROM jobs GROUP BY status`).all() as {
    status: JobStatus;
    count: number;
  }[];
  const counts: Record<JobStatus, number> = { draft: 0, published: 0, hidden: 0 };
  for (const row of rows) counts[row.status] = row.count;
  return counts;
}

function toAdminPhoto(photo: PhotoRow, base: string): AdminPhoto {
  return {
    id: photo.id,
    url: mediaUrl(base, photo.id),
    isCover: photo.is_cover === 1,
    role: photo.role,
    sortOrder: photo.sort_order,
    alt: photo.alt,
    width: photo.width,
    height: photo.height,
    suggestedRole: photo.suggested_role || "",
    suggestionReason: photo.suggestion_reason || "",
    roleConfirmed: photo.role_confirmed === 1,
    hidden: photo.hidden === 1,
    reviewFlag: photo.review_flag || "",
    capturedAt: photo.captured_at,
  };
}

function toAdmin(row: JobRow, base: string): AdminJob {
  const settings = getSettings();
  const photos = loadPhotos([row.id]).get(row.id) || [];
  const reviews = loadReviews([row.id]).get(row.id) || [];
  const publicPin = resolvePublicPin(
    {
      id: row.id,
      addressFingerprint: row.address_fingerprint,
      exactLat: row.exact_lat,
      exactLng: row.exact_lng,
      town: row.town,
      state: row.state,
      pinMode: row.pin_mode,
    },
    settings.privacyOffsetFeet,
  );
  return {
    id: row.id,
    hcpJobId: row.hcp_job_id,
    title: row.title,
    description: row.description,
    summary: row.summary || "",
    summaryStatus: row.summary_status || "",
    completedAt: row.completed_at,
    completedLabel: completedLabel(row.completed_at),
    town: row.town,
    townSlug: row.town_slug,
    neighborhood: row.neighborhood,
    state: row.state,
    zip: row.zip,
    locationLabel: locationLabel(row),
    pinMode: row.pin_mode,
    hasCoordinates: row.exact_lat != null && row.exact_lng != null,
    publicPin,
    status: row.status,
    isShowcase: row.is_showcase === 1,
    serviceLabels: labelsOf(row),
    hcpJobType: row.hcp_job_type,
    hcpTags: tagsOf(row),
    slug: row.slug,
    curated: row.curated === 1,
    source: row.source,
    href: `${base.replace(/\/$/, "")}/jobs/${row.town_slug}/${row.slug}`,
    photos: photos.filter(isSourcePhoto).map((photo) => toAdminPhoto(photo, base)),
    reviews: reviews.map((review) => ({ id: review.id, ...toReview(review) })),
    pairConfidence: row.pair_confidence,
    pairReason: row.pair_reason || "",
    visionStatus: row.vision_status || "",
    beforeAfterUrl: mediaUrlOrNull(base, photos.find((photo) => photo.asset_kind === "before_after")),
    socialUrl: mediaUrlOrNull(base, photos.find((photo) => photo.asset_kind === "social")),
  };
}

function mediaUrlOrNull(base: string, photo: PhotoRow | undefined): string | null {
  return photo ? mediaUrl(base, photo.id) : null;
}

export function listAdminJobs(status: JobStatus | "all", base: string): AdminJob[] {
  const rows =
    status === "all"
      ? (getDb().prepare(`SELECT * FROM jobs ORDER BY created_at DESC`).all() as JobRow[])
      : (getDb()
          .prepare(`SELECT * FROM jobs WHERE status = ? ORDER BY completed_at DESC, created_at DESC`)
          .all(status) as JobRow[]);
  return rows.map((row) => toAdmin(row, base));
}

export function getAdminJob(id: string, base: string): AdminJob | null {
  const row = getDb().prepare(`SELECT * FROM jobs WHERE id = ?`).get(id) as JobRow | undefined;
  if (!row) return null;
  return toAdmin(row, base);
}

export function getJobRowByHcpId(hcpId: string): JobRow | undefined {
  return getDb().prepare(`SELECT * FROM jobs WHERE hcp_job_id = ?`).get(hcpId) as JobRow | undefined;
}

function uniqueSlug(base: string, exceptId?: string): string {
  const db = getDb();
  let slug = base.slice(0, 90);
  let n = 2;
  while (true) {
    const row = db.prepare(`SELECT id FROM jobs WHERE slug = ?`).get(slug) as { id: string } | undefined;
    if (!row || row.id === exceptId) return slug;
    slug = `${base.slice(0, 80)}-${n++}`;
  }
}

export function listPhotoMatchJobs(): { id: string; addressFingerprint: string | null; completedAt: string | null; title: string }[] {
  return getDb()
    .prepare(`SELECT id, address_fingerprint AS addressFingerprint, completed_at AS completedAt, title FROM jobs`)
    .all() as { id: string; addressFingerprint: string | null; completedAt: string | null; title: string }[];
}

export function upsertMappedJob(
  mapped: MappedJob,
  source = "hcp",
  options?: { forceDraft?: boolean },
): { id: string; created: boolean; status: JobStatus } {
  const db = getDb();
  const now = new Date().toISOString();
  const existing = getJobRowByHcpId(mapped.hcpJobId);
  const settings = getSettings();

  if (!mapped.completed) {
    if (existing && existing.status !== "hidden") {
      db.prepare(`UPDATE jobs SET status = 'hidden', updated_at = ? WHERE id = ?`).run(now, existing.id);
    }
    return { id: existing?.id || "", created: false, status: "hidden" };
  }

  let status: JobStatus;
  if (options?.forceDraft && !existing?.curated) {
    status = "draft";
  } else if (existing?.curated) {
    status = existing.status;
  } else if (!existing) {
    status = settings.autoPublish ? "published" : "draft";
  } else if (settings.autoPublish) {
    status = "published";
  } else if (existing.status === "published") {
    status = "published";
  } else {
    status = "draft";
  }

  if (!existing) {
    const id = crypto.randomUUID();
    const slug = uniqueSlug(`${slugify(mapped.title)}-${mapped.hcpJobId.slice(-6)}`);
    db.prepare(
      `INSERT INTO jobs (
        id, hcp_job_id, address_fingerprint, title, description, completed_at, town, town_slug,
        neighborhood, state, zip, exact_lat, exact_lng, pin_mode, status, is_showcase, service_labels,
        hcp_job_type, hcp_tags, slug, curated, source, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, 'offset', ?, 0, ?, ?, ?, ?, 0, ?, ?, ?)`,
    ).run(
      id,
      mapped.hcpJobId,
      mapped.fingerprint,
      mapped.title,
      mapped.description,
      mapped.completedAt,
      mapped.town,
      mapped.townSlug,
      mapped.state,
      mapped.zip,
      mapped.exactLat,
      mapped.exactLng,
      status,
      JSON.stringify(mapped.serviceLabels),
      mapped.hcpJobType,
      JSON.stringify(mapped.hcpTags),
      slug,
      source,
      now,
      now,
    );
    rememberCustomer(db, id, mapped);
    return { id, created: true, status };
  }

  if (existing.curated) {
    db.prepare(
      `UPDATE jobs SET
        address_fingerprint = ?, completed_at = ?, town = ?, town_slug = ?, state = ?, zip = ?,
        exact_lat = ?, exact_lng = ?, hcp_job_type = ?, hcp_tags = ?, status = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      mapped.fingerprint,
      mapped.completedAt,
      mapped.town,
      mapped.townSlug,
      mapped.state,
      mapped.zip,
      mapped.exactLat,
      mapped.exactLng,
      mapped.hcpJobType,
      JSON.stringify(mapped.hcpTags),
      status,
      now,
      existing.id,
    );
  } else {
    db.prepare(
      `UPDATE jobs SET
        address_fingerprint = ?, title = ?, description = ?, completed_at = ?, town = ?, town_slug = ?,
        state = ?, zip = ?, exact_lat = ?, exact_lng = ?, service_labels = ?, hcp_job_type = ?,
        hcp_tags = ?, status = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      mapped.fingerprint,
      mapped.title,
      mapped.description,
      mapped.completedAt,
      mapped.town,
      mapped.townSlug,
      mapped.state,
      mapped.zip,
      mapped.exactLat,
      mapped.exactLng,
      JSON.stringify(mapped.serviceLabels),
      mapped.hcpJobType,
      JSON.stringify(mapped.hcpTags),
      status,
      now,
      existing.id,
    );
  }
  rememberCustomer(db, existing.id, mapped);
  return { id: existing.id, created: false, status };
}

function rememberCustomer(db: ReturnType<typeof getDb>, id: string, mapped: MappedJob): void {
  if (!mapped.customerInitials && !mapped.customerNameHash) return;
  db.prepare(
    `UPDATE jobs SET customer_initials = CASE WHEN ? != '' THEN ? ELSE customer_initials END,
      customer_name_hash = CASE WHEN ? != '' THEN ? ELSE customer_name_hash END WHERE id = ?`,
  ).run(mapped.customerInitials, mapped.customerInitials, mapped.customerNameHash, mapped.customerNameHash, id);
}

export function saveDraftSummary(id: string, text: string): void {
  getDb()
    .prepare(`UPDATE jobs SET summary = ?, summary_status = 'draft', updated_at = ? WHERE id = ?`)
    .run(text.slice(0, 1200), new Date().toISOString(), id);
}

export function approveSummary(id: string): void {
  const row = getDb().prepare(`SELECT summary FROM jobs WHERE id = ?`).get(id) as { summary: string } | undefined;
  if (!row?.summary.trim()) throw new ValidationError("Write a summary before approving it.");
  getDb()
    .prepare(`UPDATE jobs SET summary_status = 'approved', description = ?, updated_at = ? WHERE id = ?`)
    .run(row.summary, new Date().toISOString(), id);
}

export function unpublishByHcpId(hcpId: string): boolean {
  const result = getDb()
    .prepare(`UPDATE jobs SET status = 'hidden', updated_at = ? WHERE hcp_job_id = ? AND status != 'hidden'`)
    .run(new Date().toISOString(), hcpId);
  return result.changes > 0;
}

export function findPhotoByAttachment(jobId: string, attachmentId: string): PhotoRow | undefined {
  return getDb()
    .prepare(`SELECT * FROM photos WHERE job_id = ? AND hcp_attachment_id = ?`)
    .get(jobId, attachmentId) as PhotoRow | undefined;
}

export function findPhotoByHash(jobId: string, hash: string): PhotoRow | undefined {
  if (!hash) return undefined;
  return getDb()
    .prepare(`SELECT * FROM photos WHERE job_id = ? AND content_hash = ?`)
    .get(jobId, hash) as PhotoRow | undefined;
}

export function storeLineItems(jobId: string, names: string[]): void {
  getDb().prepare(`UPDATE jobs SET line_items = ? WHERE id = ?`).run(JSON.stringify(names.slice(0, 40)), jobId);
}

function lineItemsOf(raw: string | null | undefined): string[] {
  try {
    const parsed = JSON.parse(raw || "[]") as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export function lookupSlugRedirect(townSlug: string, slug: string): string | null {
  let current = slug;
  const seen = new Set<string>();
  for (let hop = 0; hop < 4; hop += 1) {
    if (seen.has(current)) break;
    seen.add(current);
    const row = getDb()
      .prepare(`SELECT target_slug FROM slug_redirects WHERE town_slug = ? AND slug = ?`)
      .get(townSlug, current) as { target_slug: string } | undefined;
    if (!row?.target_slug || row.target_slug === current) break;
    current = row.target_slug;
  }
  return current === slug ? null : current;
}

function rememberSlugRedirect(townSlug: string, from: string, to: string): void {
  if (!from || !to || from === to) return;
  const db = getDb();
  db.prepare(`UPDATE slug_redirects SET target_slug = ? WHERE town_slug = ? AND target_slug = ? AND slug != ?`).run(to, townSlug, from, to);
  db.prepare(`DELETE FROM slug_redirects WHERE town_slug = ? AND slug = ?`).run(townSlug, to);
  db.prepare(
    `INSERT INTO slug_redirects (town_slug, slug, target_slug) VALUES (?, ?, ?)
     ON CONFLICT(town_slug, slug) DO UPDATE SET target_slug = excluded.target_slug`,
  ).run(townSlug, from, to);
}

export async function reresolveJob(
  id: string,
  options?: { grok?: boolean; images?: Buffer[] },
): Promise<{ updated: boolean; skipped: boolean }> {
  const row = getDb().prepare(`SELECT * FROM jobs WHERE id = ?`).get(id) as (JobRow & { service_override?: number; line_items?: string }) | undefined;
  if (!row) return { updated: false, skipped: true };
  if (row.service_override) return { updated: false, skipped: true };
  let resolved = resolveServiceRules({
    jobType: row.hcp_job_type || "",
    tags: tagsOf(row),
    lineItems: lineItemsOf(row.line_items),
    summary: [row.summary, row.description].filter(Boolean).join("\n"),
  });
  if (resolved.ambiguous && options?.grok !== false && process.env.XAI_API_KEY?.trim()) {
    let images = options?.images;
    if (!images) {
      const { readStoredObject } = await import("./storage");
      const { downscaleForVision } = await import("./composites");
      const photos = getDb()
        .prepare(
          `SELECT storage_key FROM photos WHERE job_id = ? AND COALESCE(asset_kind, '') = '' AND (role IN ('before', 'after') OR suggested_role IN ('before', 'after')) LIMIT 4`,
        )
        .all(id) as { storage_key: string }[];
      images = [];
      for (const photo of photos) {
        const file = await readStoredObject(photo.storage_key);
        if (file?.body.length) images.push(await downscaleForVision(file.body).catch(() => file.body));
      }
    }
    const guess = await guessServiceWithGrok({
      lines: lineItemsOf(row.line_items),
      summary: row.summary || row.description || "",
      images,
    });
    if (guess) {
      const rest = resolved.slugs.filter((slug) => slug !== guess.slug && !(slug === "pressure-washing" && guess.slug !== "pressure-washing"));
      resolved = { slugs: [guess.slug, ...rest], ambiguous: false };
    }
  }
  const slugs = resolved.slugs;
  const title = titleFromServices(slugs, row.town).slice(0, 140);
  const labels = slugs.map((slug: HubSlug) => serviceLabel(slug));
  const now = new Date().toISOString();
  let slug = row.slug;
  const rewriteSlug = row.status !== "published" || slugHasEquipmentName(row.slug);
  if (rewriteSlug) {
    const next = uniqueSlug(slugify(title), row.id);
    if (next !== row.slug) {
      rememberSlugRedirect(row.town_slug, row.slug, next);
      slug = next;
    }
  }
  const same =
    row.title === title && JSON.stringify(labelsOf(row)) === JSON.stringify(labels) && slug === row.slug;
  if (same) return { updated: false, skipped: false };
  getDb()
    .prepare(`UPDATE jobs SET title = ?, service_labels = ?, slug = ?, updated_at = ? WHERE id = ?`)
    .run(title, JSON.stringify(labels), slug, now, id);
  return { updated: true, skipped: false };
}

export async function reresolveAllServices(): Promise<{ updated: number; skipped: number }> {
  const rows = getDb().prepare(`SELECT id FROM jobs`).all() as { id: string }[];
  let updated = 0;
  let skipped = 0;
  for (const row of rows) {
    const result = await reresolveJob(row.id);
    if (result.skipped) skipped += 1;
    else if (result.updated) updated += 1;
  }
  return { updated, skipped };
}

export function addPhoto(input: {
  jobId: string;
  storageKey: string;
  role: PhotoRole;
  attachmentId: string | null;
  width: number;
  height: number;
  alt: string;
  contentHash?: string;
  capturedAt?: string | null;
  suggestedRole?: string;
  suggestionReason?: string;
  roleConfirmed?: boolean;
  makeCover?: boolean;
  hidden?: boolean;
  assetKind?: string;
  reviewFlag?: string;
  visionLabel?: string;
}): string {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const existing = db.prepare(`SELECT COUNT(*) AS c FROM photos WHERE job_id = ?`).get(input.jobId) as { c: number };
  const sort = existing.c;
  const isCover = input.makeCover ? 1 : 0;
  db.prepare(
    `INSERT INTO photos (
      id, job_id, storage_key, is_cover, role, sort_order, hcp_attachment_id, width, height, alt,
      content_hash, captured_at, suggested_role, suggestion_reason, role_confirmed, hidden, review_flag, vision_label, asset_kind, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.jobId,
    input.storageKey,
    isCover,
    input.role,
    sort,
    input.attachmentId,
    input.width,
    input.height,
    input.alt,
    input.contentHash || "",
    input.capturedAt || null,
    input.suggestedRole || "",
    input.suggestionReason || "",
    input.roleConfirmed ? 1 : 0,
    input.hidden ? 1 : 0,
    input.reviewFlag || "",
    input.visionLabel || "",
    input.assetKind || "",
    now,
  );
  return id;
}

export function applyPhotoAction(
  photoId: string,
  action: "before" | "after" | "general" | "hero" | "hide" | "unhide",
  base: string,
): AdminPhoto[] | null {
  const db = getDb();
  const photo = db.prepare(`SELECT * FROM photos WHERE id = ?`).get(photoId) as PhotoRow | undefined;
  if (!photo) return null;
  if (action === "hide") {
    db.prepare(`UPDATE photos SET hidden = 1, is_cover = 0 WHERE id = ?`).run(photoId);
  } else if (action === "unhide") {
    db.prepare(`UPDATE photos SET hidden = 0 WHERE id = ?`).run(photoId);
  } else if (action === "hero") {
    db.prepare(`UPDATE photos SET is_cover = 0 WHERE job_id = ?`).run(photo.job_id);
    db.prepare(`UPDATE photos SET is_cover = 1, hidden = 0, role_confirmed = 1 WHERE id = ?`).run(photoId);
  } else {
    if (action === "before" || action === "after") {
      db.prepare(`UPDATE photos SET role = 'general' WHERE job_id = ? AND role = ? AND id != ?`).run(photo.job_id, action, photoId);
    }
    db.prepare(`UPDATE photos SET role = ?, role_confirmed = 1, hidden = 0 WHERE id = ?`).run(action, photoId);
  }
  return (loadPhotos([photo.job_id]).get(photo.job_id) || []).map((item) => toAdminPhoto(item, base));
}

export type AdminUpdate = {
  title?: string;
  description?: string;
  neighborhood?: string;
  serviceLabels?: string[];
  isShowcase?: boolean;
  pinMode?: "offset" | "town_center";
  status?: JobStatus;
  photos?: { id: string; role: PhotoRole; isCover: boolean; sortOrder: number }[];
  review?: {
    reviewerName: string;
    rating: number;
    text: string;
    ownerResponse?: string;
    source: "google" | "facebook" | "other";
  } | null;
};

export function updateAdminJob(id: string, input: AdminUpdate, base: string): AdminJob {
  const db = getDb();
  const existing = db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(id) as JobRow | undefined;
  if (!existing) throw new ValidationError("Job not found");

  const title = input.title !== undefined ? scrubText(input.title).slice(0, 140) : existing.title;
  if (!title.trim()) throw new ValidationError("Title is required");
  const description = input.description !== undefined ? scrubText(input.description).slice(0, 5000) : existing.description;
  const neighborhood = input.neighborhood !== undefined ? input.neighborhood.trim().slice(0, 80) : existing.neighborhood;
  if (neighborhood && looksLikeStreet(neighborhood)) {
    throw new ValidationError("Enter a neighborhood or village, not a street address.");
  }
  const serviceLabels = input.serviceLabels
    ? input.serviceLabels
        .map((label) => scrubText(label).slice(0, 60))
        .filter(Boolean)
        .slice(0, 12)
    : labelsOf(existing);
  const pinMode = input.pinMode === "town_center" || input.pinMode === "offset" ? input.pinMode : existing.pin_mode;
  const status = input.status && ["draft", "published", "hidden"].includes(input.status) ? input.status : existing.status;
  if (status === "published") {
    const pending = db.prepare(
      `SELECT COUNT(*) AS c FROM photos WHERE job_id = ? AND hidden = 0 AND role_confirmed = 0 AND COALESCE(asset_kind, '') = ''`,
    ).get(id) as {
      c: number;
    };
    if (pending.c > 0) throw new ValidationError("Confirm or hide each photo before publishing.");
  }
  const showcase = input.isShowcase === undefined ? existing.is_showcase : input.isShowcase ? 1 : 0;
  const now = new Date().toISOString();

  const previousLabels = JSON.stringify(labelsOf(existing));
  const nextLabels = JSON.stringify(serviceLabels);
  const override = nextLabels !== previousLabels ? 1 : Number((existing as JobRow & { service_override?: number }).service_override || 0);
  db.prepare(
    `UPDATE jobs SET title = ?, description = ?, neighborhood = ?, service_labels = ?, pin_mode = ?,
      status = ?, is_showcase = ?, curated = 1, service_override = ?, updated_at = ? WHERE id = ?`,
  ).run(title, description, neighborhood, nextLabels, pinMode, status, showcase, override, now, id);

  if (input.photos) {
    const current = loadPhotos([id]).get(id) || [];
    const known = new Set(current.map((photo) => photo.id));
    const ordered = [...input.photos].sort((a, b) => a.sortOrder - b.sortOrder);
    if (ordered.some((photo) => !known.has(photo.id))) throw new ValidationError("Unknown photo");
    let coverId = ordered.find((photo) => photo.isCover)?.id || ordered[0]?.id;
    const update = db.prepare(`UPDATE photos SET role = ?, is_cover = ?, sort_order = ?, alt = ? WHERE id = ? AND job_id = ?`);
    ordered.forEach((photo, index) => {
      const role: PhotoRole = photo.role === "before" || photo.role === "after" ? photo.role : "general";
      const alt = `${role === "general" ? "Project" : role === "before" ? "Before" : "After"} photo of ${title}`;
      update.run(role, photo.id === coverId ? 1 : 0, index, alt, photo.id, id);
    });
  }

  if (input.review === null) {
    db.prepare(`DELETE FROM reviews WHERE job_id = ?`).run(id);
  } else if (input.review) {
    const name = scrubText(input.review.reviewerName).slice(0, 40);
    const text = scrubText(input.review.text).slice(0, 2000);
    const response = scrubText(input.review.ownerResponse || "").slice(0, 2000);
    const rating = Math.min(5, Math.max(1, Math.round(input.review.rating)));
    const source = ["google", "facebook", "other"].includes(input.review.source) ? input.review.source : "other";
    if (!name || !text) throw new ValidationError("A review needs a display name and text.");
    db.prepare(`DELETE FROM reviews WHERE job_id = ?`).run(id);
    db.prepare(
      `INSERT INTO reviews (id, job_id, reviewer_name, rating, text, owner_response, source, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(crypto.randomUUID(), id, name, rating, text, response, source, now, now);
  }

  const updated = getAdminJob(id, base);
  if (!updated) throw new ValidationError("Job not found");
  return updated;
}

export async function deleteDemoJobs(): Promise<number> {
  const db = getDb();
  const jobs = db
    .prepare(`SELECT id FROM jobs WHERE source = 'seed' OR hcp_job_id LIKE 'seed_%'`)
    .all() as { id: string }[];
  if (!jobs.length) return 0;
  const ids = jobs.map((job) => job.id);
  const placeholders = ids.map(() => "?").join(",");
  const photos = db.prepare(`SELECT storage_key FROM photos WHERE job_id IN (${placeholders})`).all(...ids) as {
    storage_key: string;
  }[];
  const tx = db.transaction(() => {
    db.prepare(`DELETE FROM jobs WHERE id IN (${placeholders})`).run(...ids);
  });
  tx();
  await Promise.all(photos.map((photo) => deleteStoredObject(photo.storage_key).catch(() => undefined)));
  return jobs.length;
}

export type FeaturedPhoto = {
  url: string;
  width: number | null;
  height: number | null;
  alt: string;
};

export type FeaturedReviewQuote = {
  text: string;
  rating: number;
  authorInitials: string;
};

export type FeaturedProject = {
  id: string;
  slug: string;
  title: string;
  serviceSlug: string;
  serviceLabel: string;
  town: string;
  state: string;
  completedDate: string;
  summary: string;
  heroPhoto: FeaturedPhoto | null;
  beforePhoto: FeaturedPhoto | null;
  afterPhoto: FeaturedPhoto | null;
  reviewQuote: FeaturedReviewQuote | null;
  storyUrl: string;
  map: { lat: number; lng: number } | null;
  isExample: boolean;
  beforeAfterImage: FeaturedPhoto | null;
  socialImage: FeaturedPhoto | null;
};

export function isExampleJob(row: Pick<JobRow, "source" | "hcp_job_id">): boolean {
  return row.source === "seed" || (row.hcp_job_id || "").startsWith("seed_");
}

function displayService(labels: string[], filter?: string): { slug: string; label: string } {
  const pool = filter ? labels.filter((label) => serviceMatches([label], filter)) : labels;
  const chosen = primaryService(pool.length ? pool : labels);
  const slug = serviceSlug(chosen);
  const owner = PROJECT_SERVICES.find((item) => item.slug === slug || item.matches.includes(slug));
  if (owner) return { slug: owner.slug, label: owner.label };
  return { slug, label: chosen };
}

function completedMonthYear(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "America/New_York" }).format(date);
}

function featuredPhoto(base: string, photo: PhotoRow | undefined, fallbackAlt: string): FeaturedPhoto | null {
  if (!photo) return null;
  return {
    url: mediaUrl(base, photo.id),
    width: photo.width,
    height: photo.height,
    alt: photo.alt || fallbackAlt,
  };
}

function confirmedQuote(jobId: string): FeaturedReviewQuote | null {
  const review = (confirmedReviewsForJobs([jobId]).get(jobId) || [])[0];
  if (!review) return null;
  const text = scrubText(review.text);
  const authorInitials = publicAuthorInitials(review.author_name);
  if (!text || !authorInitials) return null;
  return { text, rating: review.rating, authorInitials };
}

function toFeaturedProject(row: JobRow, photos: PhotoRow[], base: string, filter?: string): FeaturedProject {
  const visible = publicPhotos(photos);
  const service = displayService(labelsOf(row), filter);
  const summary = publicText(row);
  const alt = excerpt(summary, 140) || row.title;
  const settings = getSettings();
  const pin = resolvePublicPin(
    {
      id: row.id,
      addressFingerprint: row.address_fingerprint,
      exactLat: row.exact_lat,
      exactLng: row.exact_lng,
      town: row.town,
      state: row.state,
      pinMode: row.pin_mode,
    },
    settings.privacyOffsetFeet,
  );
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    serviceSlug: service.slug,
    serviceLabel: service.label,
    town: row.town,
    state: row.state,
    completedDate: completedMonthYear(row.completed_at),
    summary,
    heroPhoto: featuredPhoto(base, coverOf(visible) || undefined, alt),
    beforePhoto: featuredPhoto(base, visible.find((photo) => photo.role === "before"), alt),
    afterPhoto: featuredPhoto(base, visible.find((photo) => photo.role === "after"), alt),
    reviewQuote: confirmedQuote(row.id),
    storyUrl: `${base.replace(/\/$/, "")}/jobs/${row.town_slug}/${row.slug}`,
    map: pin,
    isExample: isExampleJob(row),
    beforeAfterImage:
      row.status === "published" ? featuredPhoto(base, photos.find((photo) => photo.asset_kind === "before_after"), "Before and after") : null,
    socialImage: row.status === "published" ? featuredPhoto(base, photos.find((photo) => photo.asset_kind === "social"), "Before and after") : null,
  };
}

function hubRows(options: { town?: string; service?: string; includeExamples?: boolean }): JobRow[] {
  return publishedRows().filter((row) => {
    if (row.curated !== 1) return false;
    if (isExampleJob(row) && !options.includeExamples) return false;
    return matchesTown(row, options.town) && matchesService(row, options.service);
  });
}

export function featuredQuery(url: URL): {
  town?: string;
  service?: string;
  limit: number;
  includeExamples: boolean;
} {
  const town = url.searchParams.get("town")?.trim() || undefined;
  const service = url.searchParams.get("service")?.trim() || undefined;
  const rawLimit = Number(url.searchParams.get("limit") || 12);
  const limit = Number.isFinite(rawLimit) ? Math.min(48, Math.max(1, Math.round(rawLimit))) : 12;
  const examples = url.searchParams.get("examples");
  return { town, service, limit, includeExamples: examples === "1" || examples === "true" };
}

export function listFeaturedProjects(options: {
  base: string;
  town?: string;
  service?: string;
  limit?: number;
  includeExamples?: boolean;
}): FeaturedProject[] {
  const rows = hubRows(options).slice(0, options.limit ?? 12);
  const photoMap = loadPhotos(rows.map((row) => row.id));
  return rows.map((row) => toFeaturedProject(row, photoMap.get(row.id) || [], options.base, options.service));
}

export function listHubServices(options?: { includeExamples?: boolean }): { slug: string; label: string; count: number }[] {
  const rows = hubRows({ includeExamples: options?.includeExamples });
  return PROJECT_SERVICES.filter((service) => service.slug !== "christmas-light-takedown").map((service) => ({
    slug: service.slug,
    label: service.label,
    count: rows.filter((row) => serviceMatches(labelsOf(row), service.slug)).length,
  }));
}

export function publishedServices(): { slug: string; label: string; count: number }[] {
  const counts = new Map<string, { label: string; count: number }>();
  for (const row of publishedRows()) {
    for (const label of labelsOf(row)) {
      const slug = serviceSlug(label);
      const current = counts.get(slug) || { label, count: 0 };
      current.count += 1;
      counts.set(slug, current);
    }
  }
  return [...counts.entries()]
    .map(([slug, value]) => ({ slug, label: value.label, count: value.count }))
    .filter((item) => PROJECT_SERVICES.some((service) => service.slug === item.slug || service.matches.includes(item.slug)))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}
