import crypto from "crypto";
import { ABSOLUTE_MAX_ZOOM, DEFAULT_OFFSET_FEET, MAX_OFFSET_FEET, MIN_OFFSET_FEET, appSecret } from "./constants";
import { townCenter } from "./towns";

const FEET_PER_DEG_LAT = 364488;

export function clampOffsetFeet(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_OFFSET_FEET;
  return Math.min(MAX_OFFSET_FEET, Math.max(MIN_OFFSET_FEET, Math.round(value)));
}

export function clampMaxZoom(value: number): number {
  if (!Number.isFinite(value)) return ABSOLUTE_MAX_ZOOM;
  return Math.min(ABSOLUTE_MAX_ZOOM, Math.max(8, Math.round(value)));
}

export function offsetAngle(key: string, salt = appSecret("PIN_SALT")): number {
  const mac = crypto.createHmac("sha256", salt).update(key).digest();
  const fraction = mac.readUInt32BE(0) / 0xffffffff;
  return fraction * Math.PI * 2;
}

/**
 * Move a point a fixed distance on a bearing derived from `key`.
 * The same key and salt always produce the same public pin.
 * The salt stays on the server so a public job id cannot be reversed to the house.
 */
export function publicCoordinate(
  key: string,
  lat: number,
  lng: number,
  offsetFeet: number,
  salt = appSecret("PIN_SALT"),
): { lat: number; lng: number } {
  const feet = clampOffsetFeet(offsetFeet);
  const angle = offsetAngle(key, salt);
  const dLat = (feet * Math.cos(angle)) / FEET_PER_DEG_LAT;
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const feetPerDegLng = FEET_PER_DEG_LAT * Math.max(0.2, Math.abs(cosLat));
  const dLng = (feet * Math.sin(angle)) / feetPerDegLng;
  return { lat: round6(lat + dLat), lng: round6(lng + dLng) };
}

export function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

export function distanceFeet(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const radius = 3958.7613 * 5280;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * radius * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function addressFingerprint(parts: {
  street?: string | null;
  street2?: string | null;
  city?: string | null;
  zip?: string | null;
}): string | null {
  const street = (parts.street || "").trim();
  const zip = (parts.zip || "").trim();
  if (!street) return null;
  const norm = [street, parts.street2 || "", parts.city || "", zip]
    .join("|")
    .toLowerCase()
    .replace(/[^a-z0-9|]/g, "");
  if (!norm.replace(/\|/g, "")) return null;
  return crypto.createHash("sha256").update(norm).digest("hex");
}

export type PinInput = {
  id: string;
  addressFingerprint: string | null;
  exactLat: number | null;
  exactLng: number | null;
  town: string;
  state: string;
  pinMode: "offset" | "town_center";
};

export function resolvePublicPin(
  job: PinInput,
  offsetFeet: number,
): { lat: number; lng: number } | null {
  if (job.pinMode === "town_center") {
    return townCenter(job.town, job.state);
  }
  if (job.exactLat == null || job.exactLng == null) return null;
  if (Math.abs(job.exactLat) < 0.0001 && Math.abs(job.exactLng) < 0.0001) return null;
  const key = job.addressFingerprint || `job:${job.id}`;
  return publicCoordinate(key, job.exactLat, job.exactLng, offsetFeet);
}
