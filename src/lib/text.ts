const STREET_RE =
  /\b\d{1,6}\s+[A-Za-z0-9.'’\-]+(?:\s+[A-Za-z0-9.'’\-]+){0,5}\s+(?:Street|St|Avenue|Ave|Road|Rd|Drive|Dr|Lane|Ln|Court|Ct|Boulevard|Blvd|Way|Place|Pl|Terrace|Ter|Circle|Cir|Trail|Trl|Highway|Hwy|Pike|Parkway|Pkwy)\b\.?/gi;

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE_RE = /(?:\+?1[-.\s]?)?(?:\(?\d{3}\)?[-.\s]*)\d{3}[-.\s]*\d{4}/g;

export function slugify(value: string): string {
  const slug = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "job";
}

export function normalizeState(value: string | null | undefined): string {
  const raw = (value || "").trim().toLowerCase();
  const map: Record<string, string> = {
    ri: "RI",
    "rhode island": "RI",
    ct: "CT",
    connecticut: "CT",
    ma: "MA",
    massachusetts: "MA",
  };
  if (map[raw]) return map[raw];
  if (/^[a-z]{2}$/i.test(value || "")) return (value || "").toUpperCase();
  return "RI";
}

export function normalizeZip(value: string | null | undefined): string {
  const match = (value || "").match(/\d{5}/);
  return match ? match[0] : "";
}

export function scrubText(text: string, extraSecrets: string[] = []): string {
  let out = text || "";
  const secrets = extraSecrets
    .map((secret) => secret.trim())
    .filter((secret) => secret.length >= 4)
    .sort((a, b) => b.length - a.length);
  for (const secret of secrets) {
    out = out.split(secret).join(" ");
  }
  out = out.replace(EMAIL_RE, " ").replace(PHONE_RE, " ").replace(STREET_RE, " ");
  return out
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function looksLikeStreet(value: string): boolean {
  return new RegExp(STREET_RE.source, "i").test(value);
}

export function excerpt(text: string, max = 180): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const sliced = clean.slice(0, max - 1);
  const trimmed = sliced.replace(/\s+\S*$/, "");
  return `${trimmed || sliced}…`;
}

export function formatDate(iso: string | null | undefined): string {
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

export function locationLabel(input: {
  neighborhood?: string | null;
  town: string;
  state: string;
  zip: string;
}): string {
  const place = input.neighborhood?.trim() || input.town;
  const state = (input.state || "RI").toUpperCase();
  const zip = input.zip ? ` ${input.zip}` : "";
  return `${place}, ${state}${zip}`.trim();
}
