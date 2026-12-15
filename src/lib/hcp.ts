import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { once } from "events";
import { MAX_DOWNLOAD_BYTES } from "./disk";

export type HcpAttachment = {
  id?: string;
  file_name?: string;
  url?: string;
  file_type?: string;
};

export type HcpJob = {
  id: string;
  description?: string | null;
  work_status?: string | null;
  work_timestamps?: {
    completed_at?: string | null;
    started_at?: string | null;
    on_my_way_at?: string | null;
  } | null;
  schedule?: { scheduled_start?: string | null; scheduled_end?: string | null } | null;
  address?: {
    street?: string | null;
    street_line_2?: string | null;
    city?: string | null;
    state?: string | null;
    zip?: string | null;
    latitude?: string | number | null;
    longitude?: string | number | null;
    lat?: string | number | null;
    lng?: string | number | null;
  } | null;
  tags?: string[] | null;
  job_fields?: { job_type?: { id?: string; name?: string } | null; business_unit?: { name?: string } | null } | null;
  attachments?: HcpAttachment[] | null;
  updated_at?: string | null;
  created_at?: string | null;
  latitude?: string | number | null;
  longitude?: string | number | null;
  customer?: Record<string, unknown> | null;
};

export type HcpClient = {
  listCompletedJobs: (page: number) => Promise<{ jobs: HcpJob[]; page: number; totalPages: number }>;
  /** Completed jobs for the map. No attachment payload. */
  listPinJobs?: (page: number) => Promise<{ jobs: HcpJob[]; page: number; totalPages: number }>;
  getJob: (id: string) => Promise<HcpJob>;
  getLineItems?: (id: string) => Promise<string[]>;
  download: (url: string) => Promise<{ body: Buffer; contentType: string } | null>;
  /** Stream the original to a temp file. The caller deletes it. */
  downloadFile?: (url: string) => Promise<{ file: string; contentType: string; cleanup: () => void } | null>;
};

function textField(row: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function pushServiceText(into: string[], row: Record<string, unknown>): void {
  const category = textField(row, ["category", "category_name", "service_category"]);
  const name = textField(row, ["name", "title"]);
  const description = textField(row, ["description"]);
  const label = category && name && !name.toLowerCase().includes(category.toLowerCase()) ? `${category} - ${name}` : name;
  if (label) into.push(label.slice(0, 200));
  if (description && description.toLowerCase() !== name.toLowerCase() && description.toLowerCase() !== label.toLowerCase()) {
    into.push(description.slice(0, 200));
  }
}

function collectItems(data: unknown, into: string[]): void {
  const record = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  const raw = Array.isArray(data)
    ? data
    : Array.isArray(record.line_items)
      ? record.line_items
      : Array.isArray(record.items)
        ? record.items
        : Array.isArray(record.data)
          ? record.data
          : Array.isArray(record.invoices)
            ? record.invoices
            : [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    if (Array.isArray(row.items) || Array.isArray(row.line_items)) {
      collectItems(row.items || row.line_items, into);
      continue;
    }
    pushServiceText(into, row);
  }
}

export function lineItemNames(data: unknown): string[] {
  const names: string[] = [];
  collectItems(data, names);
  return names.slice(0, 40);
}

export function invoiceItemNames(data: unknown): string[] {
  const names: string[] = [];
  collectItems(data, names);
  return names.slice(0, 40);
}

const HCP_BASE = "https://api.housecallpro.com";

export function parseCoord(value: unknown): number | null {
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(number)) return null;
  if (number === 0) return null;
  return number;
}

export function unwrapJob(data: unknown): HcpJob | null {
  if (!data || typeof data !== "object") return null;
  const record = data as Record<string, unknown>;
  if (typeof record.id === "string") return record as unknown as HcpJob;
  if (record.job && typeof record.job === "object") return unwrapJob(record.job);
  return null;
}

export function unwrapJobList(data: unknown): { jobs: HcpJob[]; page: number; totalPages: number } {
  const record = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const rawJobs = Array.isArray(record.jobs) ? record.jobs : [];
  const jobs = rawJobs.map((job) => unwrapJob(job)).filter((job): job is HcpJob => Boolean(job?.id));
  const page = Number(record.page || 1) || 1;
  const totalPages = Number(record.total_pages || record.totalPages || (jobs.length ? 1 : 0)) || 0;
  return { jobs, page, totalPages };
}

const HCP_MAX_RETRIES = 6;

let throttleNextAt = 0;

export function resetHcpSchedule(): void {
  throttleNextAt = 0;
}

export function perJobGapMs(): number {
  const raw = Number(process.env.HCP_MIN_INTERVAL_MS);
  if (Number.isFinite(raw) && raw >= 0) return raw;
  return 500;
}

/** Wait so per-job calls stay at about 2 per second. */
export function throttleWaitMs(now: number, nextSlot: number, gapMs = perJobGapMs()): { wait: number; nextSlot: number } {
  const wait = Math.max(0, nextSlot - now);
  return { wait, nextSlot: Math.max(now, nextSlot) + gapMs };
}

/**
 * Delay before another try. Retry-After wins. Otherwise 2s, 4s, 8s… capped at 60s, with jitter.
 * `attempt` is 1 for the first retry.
 */
export function rateLimitDelayMs(attempt: number, retryAfter: string | null, now = Date.now(), random = 0.5): number {
  const header = (retryAfter || "").trim();
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.min(60_000, Math.round(seconds * 1000));
    const when = Date.parse(header);
    if (Number.isFinite(when)) return Math.min(60_000, Math.max(0, when - now));
  }
  const base = Math.min(60_000, 2_000 * 2 ** Math.max(0, attempt - 1));
  const jitter = base * 0.2 * (Math.min(1, Math.max(0, random)) * 2 - 1);
  return Math.max(0, Math.round(Math.min(60_000, base + jitter)));
}

function perJobPath(path: string): boolean {
  return /^\/jobs\/[^/]+/.test(path);
}

export async function fetchHcp(
  path: string,
  params: URLSearchParams,
  options?: {
    fetchImpl?: typeof fetch;
    sleep?: (ms: number) => Promise<void>;
    random?: () => number;
    now?: () => number;
  },
): Promise<unknown> {
  const key = process.env.HOUSECALL_PRO_API_KEY;
  if (!key) throw new Error("HOUSECALL_PRO_API_KEY is not set");
  const fetchImpl = options?.fetchImpl || fetch;
  const sleep = options?.sleep || ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const random = options?.random || Math.random;
  const now = options?.now || Date.now;
  const url = new URL(path, HCP_BASE);
  url.search = params.toString();
  const throttle = perJobPath(path);
  for (let attempt = 0; attempt <= HCP_MAX_RETRIES; attempt += 1) {
    if (throttle) {
      const slot = throttleWaitMs(now(), throttleNextAt);
      throttleNextAt = slot.nextSlot;
      if (slot.wait > 0) await sleep(slot.wait);
    }
    const response = await fetchImpl(url, {
      headers: {
        Authorization: `Token ${key}`,
        Accept: "application/json",
      },
    });
    if (response.status === 429 && attempt < HCP_MAX_RETRIES) {
      await response.body?.cancel().catch(() => undefined);
      const delay = rateLimitDelayMs(attempt + 1, response.headers.get("retry-after"), now(), random());
      console.error(`Housecall Pro rate limited, retrying in ${delay}ms`);
      await sleep(delay);
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error(`Housecall Pro request failed (${response.status})`);
    }
    return response.json();
  }
  throw new Error("Housecall Pro request failed (429)");
}

async function hcpGet(path: string, params: URLSearchParams): Promise<unknown> {
  return fetchHcp(path, params);
}

async function streamResponse(response: Response, dest: string): Promise<"ok" | "too-big" | "empty"> {
  const advertised = Number(response.headers.get("content-length") || 0);
  if (advertised > MAX_DOWNLOAD_BYTES) {
    await response.body?.cancel().catch(() => undefined);
    return "too-big";
  }
  if (!response.body) return "empty";
  const out = fs.createWriteStream(dest);
  const reader = response.body.getReader();
  let received = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > MAX_DOWNLOAD_BYTES) {
        await reader.cancel().catch(() => undefined);
        return "too-big";
      }
      if (!out.write(Buffer.from(value))) await once(out, "drain");
    }
    await new Promise<void>((resolve, reject) => {
      out.on("error", reject);
      out.end(() => resolve());
    });
    return received === 0 ? "empty" : "ok";
  } catch (error) {
    out.destroy();
    throw error;
  }
}

/** Stream the original to a temp file. Never buffers a 10–20 MB photo in memory. */
export async function downloadAttachmentFile(
  url: string,
): Promise<{ file: string; contentType: string; cleanup: () => void } | null> {
  const response = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(60_000) });
  if (!response.ok) return null;
  const contentType = response.headers.get("content-type") || "";
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-hcp-"));
  const file = path.join(dir, "download");
  const cleanup = () => fs.rmSync(dir, { recursive: true, force: true });
  try {
    const streamed = await streamResponse(response, file);
    if (streamed === "too-big") {
      console.log("Skipped photo over 40 MB");
      cleanup();
      return null;
    }
    if (streamed !== "ok") {
      cleanup();
      return null;
    }
    return { file, contentType, cleanup };
  } catch (error) {
    cleanup();
    throw error;
  }
}

export async function downloadAttachment(url: string): Promise<{ body: Buffer; contentType: string } | null> {
  const downloaded = await downloadAttachmentFile(url);
  if (!downloaded) return null;
  try {
    const body = fs.readFileSync(downloaded.file);
    return { body, contentType: downloaded.contentType };
  } finally {
    downloaded.cleanup();
  }
}

export function liveHcpClient(): HcpClient {
  return {
    async listCompletedJobs(page: number) {
      const params = new URLSearchParams();
      params.append("work_status[]", "completed");
      params.append("expand[]", "attachments");
      params.set("page", String(page));
      params.set("page_size", "100");
      params.set("sort_by", "updated_at");
      params.set("sort_direction", "desc");
      const data = await hcpGet("/jobs", params);
      return unwrapJobList(data);
    },
    async listPinJobs(page: number) {
      const params = new URLSearchParams();
      params.append("work_status[]", "completed");
      params.set("page", String(page));
      params.set("page_size", "100");
      params.set("sort_by", "updated_at");
      params.set("sort_direction", "desc");
      const data = await hcpGet("/jobs", params);
      return unwrapJobList(data);
    },
    async getJob(id: string) {
      const params = new URLSearchParams();
      params.append("expand[]", "attachments");
      const data = await hcpGet(`/jobs/${encodeURIComponent(id)}`, params);
      const job = unwrapJob(data);
      if (!job) throw new Error("Housecall Pro did not return a job");
      return job;
    },
    async getLineItems(id: string) {
      const data = await hcpGet(`/jobs/${encodeURIComponent(id)}/line_items`, new URLSearchParams());
      const names = lineItemNames(data);
      try {
        const invoices = await hcpGet(`/jobs/${encodeURIComponent(id)}/invoices`, new URLSearchParams());
        for (const name of invoiceItemNames(invoices)) {
          if (!names.some((existing) => existing.toLowerCase() === name.toLowerCase())) names.push(name);
        }
      } catch {
        // Line items already carry the service name. A missing invoice list should not drop the job.
      }
      return names.slice(0, 40);
    },
    download: downloadAttachment,
    downloadFile: downloadAttachmentFile,
  };
}

export function isImagePayload(
  fileName: string | undefined,
  fileType: string | undefined,
  contentType: string,
  body: Buffer,
): boolean {
  const type = `${fileType || ""} ${contentType}`.toLowerCase();
  const name = (fileName || "").toLowerCase();
  const declared = type.includes("image") || /\.(jpe?g|png|webp|gif|heic|heif)$/.test(name);
  if (!declared && type && !type.includes("octet-stream") && !type.includes("binary")) return false;
  if (body.length < 12) return false;
  const jpeg = body[0] === 0xff && body[1] === 0xd8;
  const png = body[0] === 0x89 && body[1] === 0x50 && body[2] === 0x4e && body[3] === 0x47;
  const gif = body.slice(0, 3).toString("ascii") === "GIF";
  const webp = body.slice(0, 4).toString("ascii") === "RIFF" && body.slice(8, 12).toString("ascii") === "WEBP";
  const heic = body.slice(4, 8).toString("ascii") === "ftyp";
  return jpeg || png || gif || webp || heic;
}

export function roleFromFilename(name: string | undefined): "before" | "after" | "general" {
  const lower = (name || "").toLowerCase();
  if (lower.includes("before")) return "before";
  if (lower.includes("after")) return "after";
  return "general";
}

export function attachmentKey(jobId: string, attachment: HcpAttachment, index: number): string {
  if (attachment.id) return attachment.id;
  return crypto.createHash("sha256").update(`${jobId}:${index}:${attachment.file_type || "image"}`).digest("hex").slice(0, 24);
}

export function customerSecrets(job: HcpJob): string[] {
  const secrets: string[] = [];
  const address = job.address;
  if (address?.street) secrets.push(address.street);
  if (address?.street_line_2) secrets.push(address.street_line_2);
  const customer = job.customer;
  if (customer) {
    for (const key of ["first_name", "last_name", "email", "mobile_number", "home_number", "work_number", "company"]) {
      const value = customer[key];
      if (typeof value === "string" && value.trim()) secrets.push(value.trim());
    }
    const first = typeof customer.first_name === "string" ? customer.first_name.trim() : "";
    const last = typeof customer.last_name === "string" ? customer.last_name.trim() : "";
    if (first && last) secrets.push(`${first} ${last}`);
  }
  return secrets;
}
