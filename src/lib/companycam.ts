import crypto from "crypto";
import { stripImageMetadata } from "./exif";
import { isImagePayload } from "./hcp";
import { addPhoto, findPhotoByAttachment, listPhotoMatchJobs } from "./jobs";
import { addressFingerprint } from "./privacy";
import { putStoredObject } from "./storage";
import { normalizeZip } from "./text";

const COMPANYCAM_BASE = "https://api.companycam.com";
export const MATCH_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export type CompanyCamAddress = {
  street_address_1?: string | null;
  street_address_2?: string | null;
  city?: string | null;
  state?: string | null;
  postal_code?: string | null;
};

export type CompanyCamProject = {
  id: string | number;
  address?: CompanyCamAddress | null;
  updated_at?: number | string | null;
};

export type CompanyCamPhoto = {
  id: string | number;
  internal?: boolean | null;
  description?: string | null;
  captured_at?: number | string | null;
  uris?: { type?: string; uri?: string; url?: string }[] | null;
};

export type CompanyCamClient = {
  listProjects: (page: number) => Promise<CompanyCamProject[]>;
  listPhotos: (projectId: string) => Promise<CompanyCamPhoto[]>;
  download: (url: string) => Promise<{ body: Buffer; contentType: string } | null>;
};

export type MatchJob = {
  id: string;
  addressFingerprint: string | null;
  completedAt: string | null;
  title: string;
};

export function toMillis(value: number | string | null | undefined): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value < 1e12 ? value * 1000 : value;
  }
  if (typeof value === "string" && value.trim()) {
    const numeric = Number(value);
    if (Number.isFinite(numeric)) return numeric < 1e12 ? numeric * 1000 : numeric;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function projectFingerprint(project: CompanyCamProject): string | null {
  return addressFingerprint({
    street: project.address?.street_address_1,
    street2: project.address?.street_address_2,
    city: project.address?.city,
    zip: normalizeZip(project.address?.postal_code),
  });
}

/**
 * Pair a CompanyCam photo with the Housecall Pro job at the same address
 * whose completed date is closest to the capture time, inside a one-week window.
 */
export function pickJobForPhoto(
  fingerprint: string | null,
  capturedAtMs: number | null,
  jobs: MatchJob[],
  windowMs = MATCH_WINDOW_MS,
): string | null {
  if (!fingerprint || capturedAtMs == null) return null;
  let best: { id: string; delta: number } | null = null;
  for (const job of jobs) {
    if (job.addressFingerprint !== fingerprint || !job.completedAt) continue;
    const completed = Date.parse(job.completedAt);
    if (!Number.isFinite(completed)) continue;
    const delta = Math.abs(completed - capturedAtMs);
    if (delta > windowMs) continue;
    if (!best || delta < best.delta) best = { id: job.id, delta };
  }
  return best?.id ?? null;
}

export function photoDownloadUrl(photo: CompanyCamPhoto): string | null {
  const uris = photo.uris || [];
  const preferred = ["original", "web", "thumbnail"];
  for (const type of preferred) {
    const hit = uris.find((item) => (item.type || "").toLowerCase() === type);
    const url = hit?.uri || hit?.url;
    if (url) return url;
  }
  const fallback = uris.find((item) => item.uri || item.url);
  return fallback?.uri || fallback?.url || null;
}

async function companyCamGet(path: string): Promise<unknown> {
  const token = process.env.COMPANYCAM_API_TOKEN?.trim();
  if (!token) throw new Error("COMPANYCAM_API_TOKEN is not set");
  const response = await fetch(`${COMPANYCAM_BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`CompanyCam request failed (${response.status})`);
  return response.json();
}

function asList<T>(data: unknown): T[] {
  return Array.isArray(data) ? (data as T[]) : [];
}

export function liveCompanyCamClient(): CompanyCamClient {
  return {
    async listProjects(page: number) {
      const data = await companyCamGet(`/v2/projects?page=${page}&per_page=50&status=active`);
      return asList<CompanyCamProject>(data);
    },
    async listPhotos(projectId: string) {
      const photos: CompanyCamPhoto[] = [];
      for (let page = 1; page <= 5; page += 1) {
        const data = await companyCamGet(
          `/v2/projects/${encodeURIComponent(projectId)}/photos?page=${page}&per_page=50`,
        );
        const batch = asList<CompanyCamPhoto>(data);
        photos.push(...batch);
        if (batch.length < 50) break;
      }
      return photos;
    },
    async download(url: string) {
      const response = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(20000) });
      if (!response.ok) return null;
      const body = Buffer.from(await response.arrayBuffer());
      if (!body.length || body.length > 15 * 1024 * 1024) return null;
      return { body, contentType: response.headers.get("content-type") || "" };
    },
  };
}

export async function pullCompanyCamPhotos(client: CompanyCamClient = liveCompanyCamClient()): Promise<{
  projectsSeen: number;
  photosSaved: number;
  matchedProjects: number;
}> {
  const jobs = listPhotoMatchJobs();
  let projectsSeen = 0;
  let photosSaved = 0;
  let matchedProjects = 0;

  for (let page = 1; page <= 20; page += 1) {
    const projects = await client.listProjects(page);
    if (!projects.length) break;
    for (const project of projects) {
      projectsSeen += 1;
      const fingerprint = projectFingerprint(project);
      if (!fingerprint) continue;
      const photos = await client.listPhotos(String(project.id));
      let matched = false;
      for (const photo of photos) {
        if (photo.internal) continue;
        const jobId = pickJobForPhoto(fingerprint, toMillis(photo.captured_at), jobs);
        if (!jobId) continue;
        matched = true;
        const attachmentId = `cc:${photo.id}`;
        if (findPhotoByAttachment(jobId, attachmentId)) continue;
        const url = photoDownloadUrl(photo);
        if (!url) continue;
        try {
          const file = await client.download(url);
          if (!file || !isImagePayload(undefined, "image/jpeg", file.contentType, file.body)) continue;
          const stripped = await stripImageMetadata(file.body);
          const storageKey = `photos/${crypto.randomUUID()}.jpg`;
          await putStoredObject(storageKey, stripped.buffer, "image/jpeg");
          const description = (photo.description || "").toLowerCase();
          const role = description.includes("before") ? "before" : description.includes("after") ? "after" : "general";
          const title = jobs.find((job) => job.id === jobId)?.title || "Completed project";
          addPhoto({
            jobId,
            storageKey,
            role: "general",
            attachmentId,
            width: stripped.width,
            height: stripped.height,
            alt: `Photo of ${title}`,
            suggestedRole: role,
            suggestionReason: "CompanyCam note. Confirm it before it can publish.",
            roleConfirmed: false,
          });
          photosSaved += 1;
        } catch (error) {
          console.error(`Skipped CompanyCam photo ${photo.id}: ${error instanceof Error ? error.message : "download failed"}`);
        }
      }
      if (matched) matchedProjects += 1;
    }
    if (projects.length < 50) break;
  }

  return { projectsSeen, photosSaved, matchedProjects };
}
