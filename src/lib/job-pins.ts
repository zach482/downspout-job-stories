import crypto from "crypto";
import { getDb } from "./db";
import { appSecret } from "./constants";
import { lineItemNames, parseCoord, type HcpClient, type HcpJob } from "./hcp";
import { distanceFeet, round6 } from "./privacy";
import { searchTextHouse, searchTextLocation } from "./visitor-geocode";
import { isLightTakedownSeason, lightSignals, resolveServiceRules, serviceLabel, type HubSlug } from "./service-resolve";
import { completedStatus, serviceMatches } from "./services";
import { townByZip, townCenter } from "./towns";
import { normalizeState, normalizeZip, slugify } from "./text";

const PIN_YEAR = 2026;
const MIN_MILES = 0.15;
const MAX_MILES = 0.3;
const FEET_PER_MILE = 5280;
const FEET_PER_DEG_LAT = 364488;
const MAX_PIN_PAGES = 80;
const CURSOR_KEY = "job_pin_cursor";
const CURSOR_RESET_FLAG = "job_pin_cursor_reset_v2";
const MAP_RULES_FLAG = "job_pin_map_rules_v3";
const LIGHT_RULES_FLAG = "job_pin_light_rules_v4";
const PASS_PROGRESS = "job_pin_light_rules_v4_progress";
const HOUSE_MILES = 15;

export const TAKEDOWN_SLUG = "christmas-light-takedown";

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

export type PublicJobPin = {
  id: string;
  lat: number;
  lng: number;
  town: string;
  state: string;
  service: string;
  serviceLabel: string;
  month: string;
  beforeAfterUrl: string | null;
  storyUrl: string | null;
};

type StoredPin = {
  pinKey: string;
  hcpJobId: string;
  completedMonth: string;
  town: string;
  townSlug: string;
  state: string;
  zip: string;
  service: HubSlug;
  lat: number;
  lng: number;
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

export function calendarYear(iso: string | null | undefined, timeZone = "America/New_York"): number | null {
  const time = Date.parse(iso || "");
  if (!Number.isFinite(time)) return null;
  const year = Number(new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric" }).format(new Date(time)));
  return Number.isFinite(year) ? year : null;
}

export function pinWhen(job: HcpJob): string {
  return job.work_timestamps?.completed_at || job.schedule?.scheduled_end || job.schedule?.scheduled_start || "";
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

export type PinDraft =
  | { ok: true; pin: Omit<StoredPin, "lat" | "lng">; services: HubSlug[]; source: { lat: number; lng: number } | null }
  | { ok: false; reason: "not-completed" | "not-year" | "no-town" | "no-service" };

export function mapTradeSlugs(slugs: string[]): HubSlug[] {
  const kept: HubSlug[] = [];
  for (const slug of slugs) {
    if (slug === TAKEDOWN_SLUG || !TRADE.has(slug)) continue;
    if (!kept.includes(slug as HubSlug)) kept.push(slug as HubSlug);
  }
  return kept;
}

export function serviceTexts(job: HcpJob, lineItems: string[] = []): string[] {
  return [
    job.job_fields?.job_type?.name || "",
    ...(job.tags || []).filter((tag) => tag.trim().toLowerCase() !== "5 star review"),
    ...embeddedLines(job),
    ...lineItems,
    job.description || "",
  ].filter((text) => text.trim());
}

/**
 * Public services for a map pin. Takedown is never shown as installation.
 * A lights-only job with no install wording in Jan–Apr is takedown-only.
 */
export function servicesForMap(job: HcpJob, lineItems: string[] = []): HubSlug[] {
  const texts = serviceTexts(job, lineItems);
  const resolved = resolveServiceRules({
    jobType: job.job_fields?.job_type?.name || "",
    tags: (job.tags || []).filter((tag) => tag.trim().toLowerCase() !== "5 star review"),
    lineItems: [...embeddedLines(job), ...lineItems],
    summary: job.description || "",
  });
  let services = mapTradeSlugs(resolved.slugs);
  const lights = lightSignals(texts);
  const other = services.filter((slug) => slug !== "christmas-light-installation");
  if (lights.takedown) return other;
  const lightsOnly = services.length > 0 && other.length === 0 && services.every((slug) => slug === "christmas-light-installation");
  if (lightsOnly && !lights.installWording && isLightTakedownSeason(pinWhen(job))) return [];
  return services;
}

export function isTakedownOnlyJob(job: HcpJob, lineItems: string[] = []): boolean {
  const texts = serviceTexts(job, lineItems);
  const lights = lightSignals(texts);
  if (!lights.takedown && !lights.installation) return false;
  return servicesForMap(job, lineItems).length === 0;
}

/**
 * Keyword resolution only. Never calls Grok.
 * The draft does not keep the street, customer, or the raw coordinate for the public payload.
 */
export function jobPinDraft(job: HcpJob, lineItems: string[] = []): PinDraft {
  if (!job?.id) return { ok: false, reason: "not-completed" };
  const status = (job.work_status || "").toLowerCase();
  if (/cancel|unschedul/.test(status) || !completedStatus(job.work_status)) {
    return { ok: false, reason: "not-completed" };
  }
  const when = pinWhen(job);
  if (calendarYear(when) !== PIN_YEAR) return { ok: false, reason: "not-year" };
  const zip = normalizeZip(job.address?.zip);
  const fromZip = zip ? townByZip(zip) : null;
  const town = (job.address?.city || "").trim() || fromZip?.name || "";
  const state = normalizeState(job.address?.state || fromZip?.state);
  if (!town) return { ok: false, reason: "no-town" };
  const services = servicesForMap(job, lineItems);
  const service = services[0];
  if (!service) return { ok: false, reason: "no-service" };
  const lat = parseCoord(job.address?.latitude ?? job.address?.lat ?? job.latitude);
  const lng = parseCoord(job.address?.longitude ?? job.address?.lng ?? job.longitude);
  const source = lat != null && lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
  return {
    ok: true,
    source,
    services,
    pin: {
      pinKey: pinKey(job.id),
      hcpJobId: job.id,
      completedMonth: monthKey(when),
      town,
      townSlug: slugify(town),
      state,
      zip,
      service,
    },
  };
}

const METERS_TO_FEET = 3.280839895013123;

function hmacOffset(seed: string, minFeet: number, maxFeet: number, salt: string): { angle: number; feet: number } {
  const mac = crypto.createHmac("sha256", salt).update(seed).digest();
  const angle = (mac.readUInt32BE(0) / 0xffffffff) * Math.PI * 2;
  const spread = mac.readUInt32BE(4) / 0xffffffff;
  return { angle, feet: minFeet + spread * (maxFeet - minFeet) };
}

function shift(lat: number, lng: number, angle: number, feet: number, direction: 1 | -1): { lat: number; lng: number } {
  const dLat = (feet * Math.cos(angle)) / FEET_PER_DEG_LAT;
  const nextLat = direction === 1 ? lat : lat + direction * dLat;
  const cosLat = Math.cos((nextLat * Math.PI) / 180);
  const feetPerDegLng = FEET_PER_DEG_LAT * Math.max(0.2, Math.abs(cosLat));
  const dLng = (feet * Math.sin(angle)) / feetPerDegLng;
  return { lat: lat + direction * dLat, lng: lng + direction * dLng };
}

/** Deterministic offset of 0.15–0.3 miles. The seed is an HMAC of the job id, not the address. */
export function jitterJob(jobId: string, lat: number, lng: number, salt = appSecret("PIN_SALT")): { lat: number; lng: number } {
  const { angle, feet } = hmacOffset(`job-pin:${jobId}`, MIN_MILES * FEET_PER_MILE, MAX_MILES * FEET_PER_MILE, salt);
  const moved = shift(lat, lng, angle, feet, 1);
  return { lat: round6(moved.lat), lng: round6(moved.lng) };
}

/** A second offset, 150–300 m, so the website can plot the same jobs without reusing jobPins. */
export function jitterNearby(jobId: string, lat: number, lng: number, salt = appSecret("PIN_SALT")): { lat: number; lng: number } {
  const { angle, feet } = hmacOffset(`nearby-pin:${jobId}`, 150 * METERS_TO_FEET, 300 * METERS_TO_FEET, salt);
  const moved = shift(lat, lng, angle, feet, 1);
  return { lat: round6(moved.lat), lng: round6(moved.lng) };
}

function homeFromJobPin(jobId: string, lat: number, lng: number, salt = appSecret("PIN_SALT")): { lat: number; lng: number } {
  const { angle, feet } = hmacOffset(`job-pin:${jobId}`, MIN_MILES * FEET_PER_MILE, MAX_MILES * FEET_PER_MILE, salt);
  return shift(lat, lng, angle, feet, -1);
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

export function pointFromGeocode(data: unknown): { lat: number; lng: number } | null {
  const results = data && typeof data === "object" && Array.isArray((data as { results?: unknown }).results)
    ? ((data as { results: unknown[] }).results)
    : [];
  for (const result of results) {
    if (!result || typeof result !== "object") continue;
    const location = (result as { geometry?: { location?: { lat?: unknown; lng?: unknown } } }).geometry?.location;
    const lat = Number(location?.lat);
    const lng = Number(location?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (Math.abs(lat) < 0.01 && Math.abs(lng) < 0.01) continue;
    return { lat, lng };
  }
  return null;
}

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
  const address = [town, state, zip, "USA"].filter(Boolean).join(", ");
  return searchTextLocation(address, undefined, fetcher);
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

function addressHash(parts: string[]): string {
  return crypto.createHash("sha256").update(parts.join("|").toLowerCase()).digest("hex");
}

async function geocodeHouse(
  job: HcpJob,
  town: string,
  state: string,
  zip: string,
  fetcher: typeof fetch,
): Promise<{ lat: number; lng: number } | null> {
  const street = (job.address?.street || "").trim();
  if (!street) return null;
  const key = process.env.GOOGLE_PLACES_API_KEY?.trim();
  const hash = addressHash([street, job.address?.street_line_2 || "", town, state, zip]);
  const cached = getDb().prepare(`SELECT lat, lng FROM address_geocodes WHERE address_hash = ?`).get(hash) as
    | { lat: number; lng: number }
    | undefined;
  if (cached && housePointNearTown(cached, town, state, zip)) return cached;
  if (cached) getDb().prepare(`DELETE FROM address_geocodes WHERE address_hash = ?`).run(hash);
  if (!key) return null;
  const address = [street, town, state, zip, "USA"].filter(Boolean).join(", ");
  const hit = await searchTextHouse(address, key, fetcher);
  if (!hit || !housePointNearTown(hit, town, state, zip, hit.state)) {
    if (hit) console.error("Google Places house result was more than 15 miles from the town or in another state");
    return null;
  }
  getDb()
    .prepare(`INSERT INTO address_geocodes (address_hash, lat, lng) VALUES (?, ?, ?) ON CONFLICT(address_hash) DO NOTHING`)
    .run(hash, hit.lat, hit.lng);
  return { lat: hit.lat, lng: hit.lng };
}

/** A house point has to sit in the job's state and within about 15 miles of that town. */
export function housePointNearTown(
  point: { lat: number; lng: number },
  town: string,
  state: string,
  zip: string,
  resultState?: string | null,
): boolean {
  const found = stateCode(resultState);
  const wanted = stateCode(state);
  if (found && wanted && found !== wanted) return false;
  const center = bundledCentroid(town, state, zip) || cachedCentroid(slugify(town), state);
  if (!center) return true;
  return distanceFeet(point, center) <= HOUSE_MILES * FEET_PER_MILE;
}

function stateCode(value: string | null | undefined): string {
  const raw = (value || "").trim().toLowerCase();
  if (raw === "ri" || raw === "rhode island") return "RI";
  if (raw === "ct" || raw === "connecticut") return "CT";
  if (raw === "ma" || raw === "massachusetts") return "MA";
  if (/^[a-z]{2}$/.test(raw)) return raw.toUpperCase();
  return "";
}

function writePin(pin: StoredPin, services: string[]): void {
  getDb()
    .prepare(
      `INSERT INTO job_pins (pin_key, hcp_job_id, completed_month, town, town_slug, state, zip, services, service, lat, lng, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(pin_key) DO UPDATE SET
         hcp_job_id = excluded.hcp_job_id,
         completed_month = excluded.completed_month,
         town = excluded.town,
         town_slug = excluded.town_slug,
         state = excluded.state,
         zip = excluded.zip,
         services = excluded.services,
         service = excluded.service,
         lat = excluded.lat,
         lng = excluded.lng,
         updated_at = excluded.updated_at`,
    )
    .run(
      pin.pinKey,
      pin.hcpJobId,
      pin.completedMonth,
      pin.town,
      pin.townSlug,
      pin.state,
      pin.zip,
      JSON.stringify(services.length ? services : [pin.service]),
      pin.service,
      pin.lat,
      pin.lng,
      new Date().toISOString(),
    );
}

export async function recordJobPin(job: HcpJob, lineItems: string[] = [], fetcher: typeof fetch = fetch): Promise<boolean> {
  const draft = jobPinDraft(job, lineItems);
  if (!draft.ok) {
    if (job.id) deleteJobPinByHcpId(job.id);
    return false;
  }
  const street = (job.address?.street || "").trim();
  let source = draft.source;
  if (source && !housePointNearTown(source, draft.pin.town, draft.pin.state, draft.pin.zip)) source = null;
  if (!source && street) source = await geocodeHouse(job, draft.pin.town, draft.pin.state, draft.pin.zip, fetcher);
  if (!source) {
    source =
      bundledCentroid(draft.pin.town, draft.pin.state, draft.pin.zip) ||
      (await centroidFor(draft.pin.town, draft.pin.state, draft.pin.zip, fetcher));
  }
  if (!source) return false;
  const point = jitterJob(draft.pin.hcpJobId, source.lat, source.lng);
  writePin({ ...draft.pin, lat: point.lat, lng: point.lng }, draft.services);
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

type PassProgress = { page: number; jobId: string; started: string };

function readPassProgress(): PassProgress | null {
  const raw = setting(PASS_PROGRESS);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PassProgress>;
    const page = Number(parsed.page);
    if (!Number.isFinite(page) || page < 1) return null;
    return {
      page: Math.floor(page),
      jobId: typeof parsed.jobId === "string" ? parsed.jobId : "",
      started: typeof parsed.started === "string" ? parsed.started : "",
    };
  } catch {
    return null;
  }
}

function writePassProgress(progress: PassProgress): void {
  putSetting(PASS_PROGRESS, JSON.stringify({ page: progress.page, jobId: progress.jobId, started: progress.started }));
}

function clearPassProgress(): void {
  getDb().prepare(`DELETE FROM settings WHERE key = ?`).run(PASS_PROGRESS);
}

function cachedLines(jobId: string, updatedAt: string): string[] | null {
  if (!jobId || !updatedAt) return null;
  const row = getDb()
    .prepare(`SELECT lines FROM hcp_line_cache WHERE hcp_job_id = ? AND updated_at = ?`)
    .get(jobId, updatedAt) as { lines: string } | undefined;
  if (!row) return null;
  try {
    const parsed = JSON.parse(row.lines) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : null;
  } catch {
    return null;
  }
}

function storeLines(jobId: string, updatedAt: string, lines: string[]): void {
  if (!jobId || !updatedAt) return;
  getDb()
    .prepare(
      `INSERT INTO hcp_line_cache (hcp_job_id, updated_at, lines) VALUES (?, ?, ?)
       ON CONFLICT(hcp_job_id, updated_at) DO UPDATE SET lines = excluded.lines`,
    )
    .run(jobId, updatedAt, JSON.stringify(lines));
}

function needsLegacyReset(): boolean {
  if (setting(CURSOR_RESET_FLAG) !== "1" || setting(MAP_RULES_FLAG) !== "1") return true;
  const missing = getDb().prepare(`SELECT COUNT(*) AS c FROM job_pins WHERE lat IS NULL OR lng IS NULL`).get() as { c: number };
  return missing.c > 0;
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
  const lightPass = setting(LIGHT_RULES_FLAG) !== "1";
  if (needsLegacyReset()) putSetting(CURSOR_KEY, "");
  const cursor = setting(CURSOR_KEY);
  const cursorMs = stamp(cursor);
  const full = !cursorMs || lightPass;
  const saved = lightPass ? readPassProgress() : null;
  const passStarted = saved?.started || new Date().toISOString();
  let page = saved?.page || 1;
  let resumeJobId = saved?.jobId || "";
  if (lightPass && !saved) writePassProgress({ page: 1, jobId: "", started: passStarted });
  let totalPages = 1;
  let pagesFetched = 0;
  let seen = 0;
  let kept = 0;
  let skipped = 0;
  let lineLookups = 0;
  let maxUpdated = cursor;
  let maxUpdatedMs = cursorMs;
  let stop = false;
  let skipping = Boolean(resumeJobId);
  do {
    const batch = await list(page);
    pagesFetched += 1;
    totalPages = batch.totalPages || page;
    for (const job of batch.jobs) {
      const updatedMs = stamp(job.updated_at);
      if (updatedMs > maxUpdatedMs && job.updated_at) {
        maxUpdatedMs = updatedMs;
        maxUpdated = job.updated_at;
      }
      if (skipping) {
        if (job.id === resumeJobId) skipping = false;
        continue;
      }
      if (!lightPass && cursorMs && updatedMs && updatedMs < cursorMs) {
        stop = true;
        continue;
      }
      seen += 1;
      let lines: string[] = [];
      let draft = jobPinDraft(job);
      const needsLines =
        Boolean(client.getLineItems && job.id) &&
        ((!draft.ok && draft.reason === "no-service") || (draft.ok && draft.pin.service === "christmas-light-installation"));
      if (needsLines && client.getLineItems && job.id) {
        const cached = cachedLines(job.id, job.updated_at || "");
        if (cached) {
          lines = cached;
        } else {
          lineLookups += 1;
          lines = await client.getLineItems(job.id);
          storeLines(job.id, job.updated_at || "", lines);
        }
        draft = jobPinDraft(job, lines);
      }
      if (!draft.ok) {
        if (job.id && draft.reason !== "no-town") deleteJobPinByHcpId(job.id);
        skipped += 1;
      } else {
        const wrote = await recordJobPin(job, lines, fetcher);
        if (!wrote) skipped += 1;
        else kept += 1;
      }
      if (lightPass && job.id) writePassProgress({ page, jobId: job.id, started: passStarted });
    }
    if (skipping) skipping = false;
    page += 1;
    if (stop || page > totalPages || page > MAX_PIN_PAGES) break;
    const delay = Number(process.env.HCP_PAGE_DELAY_MS || 120);
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
  } while (page <= totalPages && page <= MAX_PIN_PAGES);

  if (full) {
    getDb().prepare(`DELETE FROM job_pins WHERE updated_at < ?`).run(passStarted);
  }
  getDb().prepare(`DELETE FROM job_pins WHERE completed_month NOT LIKE '2026-%'`).run();
  revalidateStoredPinLocations();
  if (maxUpdated) putSetting(CURSOR_KEY, maxUpdated);
  if (full) {
    putSetting(CURSOR_RESET_FLAG, "1");
    putSetting(MAP_RULES_FLAG, "1");
    putSetting(LIGHT_RULES_FLAG, "1");
    clearPassProgress();
  }
  return { seen, kept, skipped, pages: pagesFetched, lineLookups, full };
}

/** Stored pins are jittered. One more than about 15 miles from its town is replaced with the town centroid. */
export function revalidateStoredPinLocations(): number {
  const rows = getDb()
    .prepare(`SELECT pin_key, hcp_job_id, lat, lng, town, state, zip FROM job_pins WHERE lat IS NOT NULL AND lng IS NOT NULL`)
    .all() as { pin_key: string; hcp_job_id: string; lat: number; lng: number; town: string; state: string; zip: string }[];
  const limit = (HOUSE_MILES + MAX_MILES) * FEET_PER_MILE;
  let fixed = 0;
  for (const row of rows) {
    const center = bundledCentroid(row.town, row.state, row.zip) || cachedCentroid(slugify(row.town), row.state);
    if (!center) continue;
    if (distanceFeet({ lat: row.lat, lng: row.lng }, center) <= limit) continue;
    const point = jitterJob(row.hcp_job_id || row.pin_key, center.lat, center.lng);
    getDb()
      .prepare(`UPDATE job_pins SET lat = ?, lng = ?, updated_at = ? WHERE pin_key = ?`)
      .run(point.lat, point.lng, new Date().toISOString(), row.pin_key);
    fixed += 1;
  }
  return fixed;
}

export type NearbyPin = {
  lat: number;
  lng: number;
  services: string[];
  year: number;
};

export function publicPinId(pinKey: string): string {
  return pinKey.slice(0, 16);
}

function serviceLabels(raw: string, fallback: string): string[] {
  let slugs: string[] = [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) slugs = parsed.filter((item): item is string => typeof item === "string");
  } catch {
    slugs = [];
  }
  if (!slugs.length && fallback) slugs = [fallback];
  const labels: string[] = [];
  for (const slug of slugs) {
    if (slug === TAKEDOWN_SLUG || !TRADE.has(slug)) continue;
    const label = serviceLabel(slug);
    if (!labels.includes(label)) labels.push(label);
  }
  return labels;
}

type PinListRow = {
  pin_key: string;
  lat: number | null;
  lng: number | null;
  town: string;
  town_slug: string;
  state: string;
  service: string;
  completed_month: string;
  preview_key: string;
  story_path: string;
};

export function listJobPins(options?: { base?: string; town?: string; service?: string }): PublicJobPin[] {
  const rows = getDb()
    .prepare(
      `SELECT job_pins.pin_key, job_pins.lat, job_pins.lng, job_pins.town, job_pins.town_slug, job_pins.state,
              job_pins.service, job_pins.completed_month,
              COALESCE(job_pins.preview_key, '') AS preview_key,
              CASE WHEN jobs.status = 'published' THEN '/jobs/' || jobs.town_slug || '/' || jobs.slug ELSE '' END AS story_path
       FROM job_pins
       LEFT JOIN jobs ON jobs.hcp_job_id = job_pins.hcp_job_id
       WHERE job_pins.completed_month LIKE '2026-%' AND job_pins.lat IS NOT NULL AND job_pins.lng IS NOT NULL`,
    )
    .all() as PinListRow[];
  const needle = options?.town?.trim().toLowerCase() || "";
  const base = (options?.base || "").replace(/\/$/, "");
  const pins: PublicJobPin[] = [];
  for (const row of rows) {
    if (needle) {
      const slug = slugify(needle);
      if (row.town_slug !== slug && row.town.toLowerCase() !== needle && row.town_slug !== needle) continue;
    }
    if (row.service === TAKEDOWN_SLUG || !TRADE.has(row.service)) continue;
    if (options?.service && !serviceMatches([serviceLabel(row.service)], options.service)) continue;
    const id = publicPinId(row.pin_key);
    pins.push({
      id,
      lat: row.lat as number,
      lng: row.lng as number,
      town: row.town,
      state: row.state,
      service: row.service,
      serviceLabel: serviceLabel(row.service),
      month: monthLabel(row.completed_month),
      beforeAfterUrl: row.preview_key ? `${base}/api/media/pin/${id}` : null,
      storyUrl: row.story_path ? `${base}${row.story_path}` : null,
    });
  }
  pins.sort((a, b) => a.town.localeCompare(b.town) || a.id.localeCompare(b.id));
  return pins;
}

export function listNearbyPins(options?: { town?: string; service?: string }): NearbyPin[] {
  const rows = getDb()
    .prepare(
      `SELECT hcp_job_id, lat, lng, town, town_slug, service, services, completed_month
       FROM job_pins
       WHERE completed_month LIKE '2026-%' AND lat IS NOT NULL AND lng IS NOT NULL AND hcp_job_id != ''`,
    )
    .all() as {
      hcp_job_id: string;
      lat: number;
      lng: number;
      town: string;
      town_slug: string;
      service: string;
      services: string;
      completed_month: string;
    }[];
  const needle = options?.town?.trim().toLowerCase() || "";
  const pins: NearbyPin[] = [];
  for (const row of rows) {
    if (needle) {
      const slug = slugify(needle);
      if (row.town_slug !== slug && row.town.toLowerCase() !== needle && row.town_slug !== needle) continue;
    }
    const labels = serviceLabels(row.services, row.service);
    if (!labels.length) continue;
    if (options?.service && !serviceMatches(labels, options.service)) continue;
    const year = Number(row.completed_month.slice(0, 4));
    const home = homeFromJobPin(row.hcp_job_id, row.lat, row.lng);
    const point = jitterNearby(row.hcp_job_id, home.lat, home.lng);
    pins.push({ lat: point.lat, lng: point.lng, services: labels, year });
  }
  pins.sort((a, b) => a.lat - b.lat || a.lng - b.lng);
  return pins;
}
