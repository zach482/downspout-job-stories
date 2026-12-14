import crypto from "crypto";
import { appSecret } from "./constants";

export function matchKeysFromCustomer(customer?: Record<string, unknown> | null): {
  initials: string;
  nameHash: string;
} {
  const first = typeof customer?.first_name === "string" ? customer.first_name.trim() : "";
  const last = typeof customer?.last_name === "string" ? customer.last_name.trim() : "";
  const initials = `${first[0] || ""}${last[0] || ""}`.toUpperCase();
  const normalized = `${first} ${last}`
    .toLowerCase()
    .replace(/[^a-z\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const nameHash = normalized
    ? crypto.createHmac("sha256", appSecret("PIN_SALT")).update(`customer:${normalized}`).digest("hex")
    : "";
  return { initials, nameHash };
}

export function initialsFromAuthor(name: string): string {
  const parts = name.replace(/\./g, " ").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "";
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return `${parts[0][0] || ""}${parts[parts.length - 1][0] || ""}`.toUpperCase();
}

/** Public review byline. "Jane Smith" and "Jane S." both become "J.S." */
export function publicAuthorInitials(name: string): string {
  const raw = initialsFromAuthor(name);
  if (!raw) return "";
  return `${raw.split("").join(".")}.`;
}

export function suggestJobId(
  review: { authorName: string; publishedAt: string | null },
  jobs: { id: string; initials: string; completedAt: string | null }[],
  windowMs = 21 * 24 * 60 * 60 * 1000,
): string | null {
  const initials = initialsFromAuthor(review.authorName);
  if (!initials || !review.publishedAt) return null;
  const published = Date.parse(review.publishedAt);
  if (!Number.isFinite(published)) return null;
  let best: { id: string; delta: number } | null = null;
  for (const job of jobs) {
    if (!job.initials || job.initials !== initials || !job.completedAt) continue;
    const completed = Date.parse(job.completedAt);
    if (!Number.isFinite(completed)) continue;
    const delta = Math.abs(completed - published);
    if (delta > windowMs) continue;
    if (!best || delta < best.delta) best = { id: job.id, delta };
  }
  return best?.id ?? null;
}
