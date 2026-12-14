import crypto from "crypto";
import { adminPassword, appSecret } from "./constants";

const COOKIE = "ds_session";
const WEEK = 60 * 60 * 24 * 7;

export function sessionCookieName(): string {
  return COOKIE;
}

function sign(body: string): string {
  return crypto.createHmac("sha256", appSecret("SESSION_SECRET")).update(body).digest("base64url");
}

export function createSessionToken(now = Date.now()): string {
  const body = `v1.${now + WEEK * 1000}`;
  return `${body}.${sign(body)}`;
}

export function verifySessionToken(token: string | undefined | null, now = Date.now()): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const body = `${parts[0]}.${parts[1]}`;
  const expected = sign(body);
  const given = parts[2] || "";
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  if (a.length !== b.length) return false;
  if (!crypto.timingSafeEqual(a, b)) return false;
  const exp = Number(parts[1]);
  return Number.isFinite(exp) && exp > now;
}

export function passwordsMatch(input: string): boolean {
  if (process.env.NODE_ENV === "production" && !process.env.ADMIN_PASSWORD?.trim()) return false;
  const hash = (value: string) => crypto.createHash("sha256").update(value).digest();
  const a = hash(input);
  const b = hash(adminPassword());
  return crypto.timingSafeEqual(a, b);
}

export function readCookie(header: string | null, name = COOKIE): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export function isAdminRequest(req: Request): boolean {
  return verifySessionToken(readCookie(req.headers.get("cookie")));
}

export function sessionCookie(token: string): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${WEEK}${secure}`;
}

export function clearSessionCookie(): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secure}`;
}
