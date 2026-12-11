import crypto from "crypto";

export function signWebhook(secret: string, timestamp: string, rawBody: string): string {
  return crypto.createHmac("sha256", secret).update(`${timestamp}.${rawBody}`, "utf8").digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length || left.length === 0) return false;
  return crypto.timingSafeEqual(left, right);
}

/**
 * Housecall Pro signs `Api-Timestamp + "." + rawBody` with HMAC-SHA256.
 * The header value is the hex digest. Base64 is accepted as a fallback.
 */
export function verifyWebhookSignature(options: {
  secret: string;
  timestamp: string | null;
  signature: string | null;
  rawBody: string;
  now?: number;
  maxSkewSeconds?: number;
}): boolean {
  const { secret, timestamp, signature, rawBody } = options;
  if (!secret || !timestamp || !signature) return false;
  if (!/^\d{9,12}$/.test(timestamp)) return false;
  const now = options.now ?? Math.floor(Date.now() / 1000);
  const skew = options.maxSkewSeconds ?? 600;
  if (Math.abs(now - Number(timestamp)) > skew) return false;

  const given = signature.trim().replace(/^sha256=/i, "");
  const hex = signWebhook(secret, timestamp, rawBody);
  const base64 = crypto.createHmac("sha256", secret).update(`${timestamp}.${rawBody}`, "utf8").digest("base64");
  return safeEqual(given.toLowerCase(), hex) || safeEqual(given, base64);
}
