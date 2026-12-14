import crypto from "crypto";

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
  getJob: (id: string) => Promise<HcpJob>;
  getLineItems?: (id: string) => Promise<string[]>;
  download: (url: string) => Promise<{ body: Buffer; contentType: string } | null>;
};

export function lineItemNames(data: unknown): string[] {
  const record = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  const raw = Array.isArray(data)
    ? data
    : Array.isArray(record.line_items)
      ? record.line_items
      : Array.isArray(record.data)
        ? record.data
        : [];
  const names: string[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const name = typeof row.name === "string" ? row.name : typeof row.description === "string" ? row.description : "";
    const trimmed = name.trim();
    if (trimmed) names.push(trimmed.slice(0, 160));
  }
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

async function hcpGet(path: string, params: URLSearchParams): Promise<unknown> {
  const key = process.env.HOUSECALL_PRO_API_KEY;
  if (!key) throw new Error("HOUSECALL_PRO_API_KEY is not set");
  const url = new URL(path, HCP_BASE);
  url.search = params.toString();
  const response = await fetch(url, {
    headers: {
      Authorization: `Token ${key}`,
      Accept: "application/json",
    },
  });
  if (!response.ok) {
    throw new Error(`Housecall Pro request failed (${response.status})`);
  }
  return response.json();
}

export async function downloadAttachment(url: string): Promise<{ body: Buffer; contentType: string } | null> {
  const response = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(20000) });
  if (!response.ok) return null;
  const contentType = response.headers.get("content-type") || "";
  const advertised = Number(response.headers.get("content-length") || 0);
  if (advertised > 15 * 1024 * 1024) return null;
  const body = Buffer.from(await response.arrayBuffer());
  if (body.length > 15 * 1024 * 1024 || body.length === 0) return null;
  return { body, contentType };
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
      return lineItemNames(data);
    },
    download: downloadAttachment,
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
