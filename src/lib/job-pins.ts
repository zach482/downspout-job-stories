import crypto from "crypto";
import { getDb } from "./db";
import { appSecret } from "./constants";
import { lineItemNames, type HcpClient, type HcpJob } from "./hcp";
import { round6 } from "./privacy";
import { resolveServiceRules, serviceLabel, type HubSlug } from "./service-resolve";
import { completedStatus, serviceMatches } from "./services";
import { townByZip, townCenter } from "./towns";
import { normalizeState, normalizeZip, slugify } from "./text";

const MIN_MILES = 0.3;
const MAX_MILES = 1;
const FEET_PER_MILE = 5280;
const FEET_PER_DEG_LAT = 364488;
const MAX_PIN_PAGES = 80;
const CURSOR_KEY = "job_pin_cursor";

const TRADE = new Set<string>([
  "roof-wash",
  "house-wash",
  "siding-wash",
  "pressure-washing",
  "gutter-cleaning",
  "gutter-installation",
  "gutter-guards",
  "window-cleaning",
  "paver-cleaning",
  "paver-sealing",
  "patio-cleaning",
  "christmas-light-installation",
  "christmas-light-takedown",
]);

export type JobPinGroup = {
  town: string;
  state: string;
  lat: number;
  lng: number;
  total: number;
  services: { slug: string; label: string; count: number }[];
  recent: string;
  summary: string;
};

type StoredPin = {
  pinKey: string;
  completedMonth: string;
  town: string;
  townSlug: string;
  state: string;
  zip: string;
  services: HubSlug[];
};

export function pinKey(hcpJobId: string): string {
  return crypto.createHash("sha256").update(`hcp-job:${hcpJobId}`).digest("hex");
}

function monthKey(iso: string | null | undefined): string {
  const time = Date.parse(iso || "");
  if (!Number.isFinite(time)) return "";
  const date = new Date(time);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(ym: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!match) return "";
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 15));
  return new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(date);
}

function embeddedLines(job: HcpJob): string[] {
  const extra = job as HcpJob & { line_items?: unknown };
  if (!extra.line_items) return [];
  return lineItemNames({ line_items: extra.line_items });
}

/**
 * Keyword resolution only. Never calls Grok.
 * Street coordinates on the job are ignored; placement is the town centroid.
 */
export function jobPinDraft(
  job: HcpJob,
  lineItems: string[] = [],
): { ok: true; pin: StoredPin } | { ok: false; reason: "not-completed" | "no-town" | "no-service" } {
  if (!job?.id) return { ok: false, reason: "not-completed" };
  const status = (job.work_status || "").toLowerCase();
  if (/cancel|unschedul/.test(status) || !completedStatus(job.work_status)) {
    return { ok: false, reason: "not-completed" };
  }
  const zip = normalizeZip(job.address?.zip);
  const fromZip = zip ? townByZip(zip) : null;
  const town = (job.address?.city || "").trim() || fromZip?.name || "";
  const state = normalizeState(job.address?.state || fromZip?.state);
  if (!town) return { ok: false, reason: "no-town" };
  const resolved = resolveServiceRules({
    jobType: job.job_fields?.job_type?.name || "",
    tags: (job.tags || []).filter((tag) => tag.trim().toLowerCase() !== "5 star review"),
    lineItems: [...embeddedLines(job), ...lineItems],
    summary: job.description || "",
  });
  const services = resolved.slugs.filter((slug): slug is HubSlug => TRADE.has(slug));
  if (!services.length) return { ok: false, reason: "no-service" };
  const completed = job.work_timestamps?.completed_at || job.schedule?.scheduled_end || job.updated_at || "";
  return {
    ok: true,
    pin: {
      pinKey: pinKey(job.id),
      completedMonth: monthKey(completed),
      town,
      townSlug: slugify(town),
      state,
      zip,
      services,
    },
  };
}

/** Deterministic point around a town centroid, between 0.3 and 1 mile. Never a street geocode. */
export function jitterTown(town: string, state: string, lat: number, lng: number, salt = appSecret("PIN_SALT")): { lat: number; lng: number } {
  const key = `job-pin:${state}:${slugify(town)}`;
  const mac = crypto.createHmac("sha256", salt).update(key).digest();
  const angle = (mac.readUInt32BE(0) / 0xffffffff) * Math.PI * 2;
  const spread = mac.readUInt32BE(4) / 0xffffffff;
  const feet = (MIN_MILES + spread * (MAX_MILES - MIN_MILES)) * FEET_PER_MILE;
  const dLat = (feet * Math.cos(angle)) / FEET_PER_DEG_LAT;
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const feetPerDegLng = FEET_PER_DEG_LAT * Math.max(0.2, Math.abs(cosLat));
  const dLng = (feet * Math.sin(angle)) / feetPerDegLng;
  return { lat: round6(lat + dLat), lng: round6(lng + dLng) };
}

export function bundledCentroid(town: string, state: string, zip: string): { lat: number; lng: number } | null {
  return townCenter(town, state) || (zip ? townCenter(townByZip(zip)?.name || "", townByZip(zip)?.state) : null);
}

function cachedCentroid(townSlug: string, state: string): { lat: number; lng: number } | null {
  const row = getDb()
    .prepare(`SELECT lat, lng FROM town_geocodes WHERE town_slug = ? AND state = ?`)
    .get(townSlug, state) as { lat: number; lng: number } | undefined;
  return row || null;
}

const PLACE_TYPES = new Set([
  "locality",
  "postal_code",
  "postal_town",
  "neighborhood",
  "administrative_area_level_1",
  "administrative_area_level_2",
  "administrative_area_level_3",
  "political",
  "colloquial_area",
]);

export function centroidFromGeocode(data: unknown): { lat: number; lng: number } | null {
  const results = data && typeof data === "object" && Array.isArray((data as { results?: unknown }).results)
    ? ((data as { results: unknown[] }).results)
    : [];
  for (const result of results) {
    if (!result || typeof result !== "object") continue;
    const types = Array.isArray((result as { types?: unknown }).types)
      ? ((result as { types: unknown[] }).types.filter((item) => typeof item === "string") as string[])
      : [];
    if (types.some((type) => type === "street_address" || type === "premise" || type === "route" || type === "intersection")) {
      continue;
    }
    if (types.length && !types.some((type) => PLACE_TYPES.has(type))) continue;
    const location = (result as { geometry?: { location?: { lat?: unknown; lng?: unknown } } }).geometry?.location;
    const lat = Number(location?.lat);
    const lng = Number(location?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (Math.abs(lat) < 0.01 && Math.abs(lng) < 0.01) continue;
    return { lat, lng };
  }
  return null;
}

async function geocodeTown(
  town: string,
  state: string,
  zip: string,
  fetcher: typeof fetch,
): Promise<{ lat: number; lng: number } | null> {
  const key = process.env.GOOGLE_PLACES_API_KEY?.trim();
  if (!key) return null;
  const address = [town, state, zip].filter(Boolean).join(", ");
  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&components=${encodeURIComponent("country:US")}&key=${encodeURIComponent(key)}`;
  const response = await fetcher(url);
  if (!response.ok) return null;
  return centroidFromGeocode(await response.json());
}

/** Bundled centroid, then one cached lookup per town. The query is town, state, and zip — never a street. */
export async function centroidFor(
  town: string,
  state: string,
  zip: string,
  fetcher: typeof fetch = fetch,
): Promise<{ lat: number; lng: number } | null> {
  const bundled = bundledCentroid(town, state, zip);
  if (bundled) return bundled;
  const townSlug = slugify(town);
  const cached = cachedCentroid(townSlug, state);
  if (cached) return cached;
  const point = await geocodeTown(town, state, zip, fetcher);
  if (!point) return null;
  getDb()
    .prepare(
      `INSERT INTO town_geocodes (town_slug, state, lat, lng) VALUES (?, ?, ?, ?)
       ON CONFLICT(town_slug, state) DO UPDATE SET lat = excluded.lat, lng = excluded.lng`,
    )
    .run(townSlug, state, point.lat, point.lng);
  return point;
}

function writePin(pin: StoredPin): void {
  getDb()
    .prepare(
      `INSERT INTO job_pins (pin_key, completed_month, town, town_slug, state, zip, services, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(pin_key) DO UPDATE SET
         completed_month = excluded.completed_month,
         town = excluded.town,
         town_slug = excluded.town_slug,
         state = excluded.state,
         zip = excluded.zip,
         services = excluded.services,
         updated_at = excluded.updated_at`,
    )
    .run(pin.pinKey, pin.completedMonth, pin.town, pin.townSlug, pin.state, pin.zip, JSON.stringify(pin.services), new Date().toISOString());
}

export function recordJobPin(job: HcpJob, lineItems: string[] = []): boolean {
  const draft = jobPinDraft(job, lineItems);
  if (!draft.ok) {
    if (job.id) deleteJobPinByHcpId(job.id);
    return false;
  }
  writePin(draft.pin);
  return true;
}

export function deleteJobPinByHcpId(hcpJobId: string): void {
  if (!hcpJobId) return;
  getDb().prepare(`DELETE FROM job_pins WHERE pin_key = ?`).run(pinKey(hcpJobId));
}

function setting(key: string): string {
  const row = getDb().prepare(`SELECT value FROM settings WHERE key = ?`).get(key) as { value: string } | undefined;
  return row?.value || "";
}

function putSetting(key: string, value: string): void {
  getDb()
    .prepare(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
    .run(key, value);
}

function stamp(value: string | null | undefined): number {
  const time = Date.parse(value || "");
  return Number.isFinite(time) ? time : 0;
}

export type PinSyncResult = {
  seen: number;
  kept: number;
  skipped: number;
  pages: number;
  lineLookups: number;
  full: boolean;
};

/**
 * Page through completed Housecall Pro jobs one page at a time.
 * Story sync's SYNC_MAX_JOBS cap does not apply. Grok is never called.
 */
export async function syncJobPins(
  client: HcpClient,
  options?: { fetcher?: typeof fetch },
): Promise<PinSyncResult> {
  const list = client.listPinJobs || client.listCompletedJobs;
  const fetcher = options?.fetcher || fetch;
  const cursor = setting(CURSOR_KEY);
  const cursorMs = stamp(cursor);
  const full = !cursorMs;
  const started = new Date().toISOString();
  let page = 1;
  let totalPages = 1;
  let pagesFetched = 0;
  let seen = 0;
  let kept = 0;
  let skipped = 0;
  let lineLookups = 0;
  let maxUpdated = cursor;
  let maxUpdatedMs = cursorMs;
  let stop = false;
  do {
    const batch = await list(page);
    pagesFetched += 1;
    totalPages = batch.totalPages || page;
    for (const job of batch.jobs) {
      seen += 1;
      const updatedMs = stamp(job.updated_at);
      if (cursorMs && updatedMs && updatedMs < cursorMs) {
        stop = true;
        continue;
      }
      if (updatedMs > maxUpdatedMs && job.updated_at) {
        maxUpdatedMs = updatedMs;
        maxUpdated = job.updated_at;
      }
      let draft = jobPinDraft(job);
      if (!draft.ok && draft.reason === "no-service" && client.getLineItems && job.id) {
        lineLookups += 1;
        const lines = await client.getLineItems(job.id).catch(() => [] as string[]);
        draft = jobPinDraft(job, lines);
      }
      if (!draft.ok) {
        if (job.id && draft.reason !== "no-town") deleteJobPinByHcpId(job.id);
        skipped += 1;
        continue;
      }
      writePin(draft.pin);
      await centroidFor(draft.pin.town, draft.pin.state, draft.pin.zip, fetcher).catch(() => null);
      kept += 1;
    }
    page += 1;
    if (stop || page > totalPages || page > MAX_PIN_PAGES) break;
    const delay = Number(process.env.HCP_PAGE_DELAY_MS || 120);
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
  } while (page <= totalPages && page <= MAX_PIN_PAGES);

  if (full) {
    getDb().prepare(`DELETE FROM job_pins WHERE updated_at < ?`).run(started);
  }
  if (maxUpdated) putSetting(CURSOR_KEY, maxUpdated);
  return { seen, kept, skipped, pages: pagesFetched, lineLookups, full };
}

type PinRow = {
  town: string;
  town_slug: string;
  state: string;
  zip: string;
  services: string;
  completed_month: string;
};

function servicesOf(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string" && TRADE.has(item)) : [];
  } catch {
    return [];
  }
}

function summaryFor(town: string, total: number, services: { label: string; count: number }[]): string {
  const breakdown = services.map((service) => `${service.label} ${service.count}`).join(", ");
  const lead = `${total} ${total === 1 ? "job" : "jobs"} in ${town}`;
  return breakdown ? `${lead}: ${breakdown}` : lead;
}

export function listJobPinGroups(options?: { town?: string; service?: string }): JobPinGroup[] {
  const rows = getDb().prepare(`SELECT town, town_slug, state, zip, services, completed_month FROM job_pins`).all() as PinRow[];
  const needle = options?.town?.trim().toLowerCase() || "";
  const groups = new Map<
    string,
    { town: string; state: string; zip: string; total: number; counts: Map<string, number>; recent: string }
  >();
  for (const row of rows) {
    if (needle) {
      const slug = slugify(needle);
      if (row.town_slug !== slug && row.town.toLowerCase() !== needle && row.town_slug !== needle) continue;
    }
    const slugs = servicesOf(row.services).filter((slug) => serviceMatches([serviceLabel(slug)], options?.service));
    if (options?.service && !slugs.length) continue;
    const shown = options?.service ? slugs : servicesOf(row.services);
    const key = `${row.state}:${row.town_slug}`;
    const group = groups.get(key) || { town: row.town, state: row.state, zip: row.zip, total: 0, counts: new Map(), recent: "" };
    group.total += 1;
    if (row.completed_month > group.recent) group.recent = row.completed_month;
    for (const slug of shown) group.counts.set(slug, (group.counts.get(slug) || 0) + 1);
    groups.set(key, group);
  }
  const pins: JobPinGroup[] = [];
  for (const group of groups.values()) {
    const centroid = bundledCentroid(group.town, group.state, group.zip) || cachedCentroid(slugify(group.town), group.state);
    if (!centroid) continue;
    const point = jitterTown(group.town, group.state, centroid.lat, centroid.lng);
    const services = [...group.counts.entries()]
      .map(([slug, count]) => ({ slug, label: serviceLabel(slug), count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    pins.push({
      town: group.town,
      state: group.state,
      lat: point.lat,
      lng: point.lng,
      total: group.total,
      services,
      recent: monthLabel(group.recent),
      summary: summaryFor(group.town, group.total, services),
    });
  }
  pins.sort((a, b) => b.total - a.total || a.town.localeCompare(b.town));
  return pins;
}
