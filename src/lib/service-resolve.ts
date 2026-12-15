import { PROJECT_SERVICES } from "./services";

/** Hub slugs a public story is allowed to use. */
export const HUB_SLUGS = [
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
  "commercial",
] as const;

export type HubSlug = (typeof HUB_SLUGS)[number];

const NON_SERVICE =
  /\b(boom\s*lift|scissor\s*lift|lift\s*rental|pipeline\s*automation|trip\s*charge|travel(?:\s*charge)?|fuel|disposal|permit|discount|service\s*plan|deposit|exterior\s*service)\b/gi;

type Rule = { slug: HubSlug; pattern: RegExp };

/** Longer, more specific phrases first. */
const RULES: Rule[] = [
  { slug: "gutter-guards", pattern: /\b(gutter\s*guards?|leaf\s*guards?|leaf\s*filter|gutter\s*guard\s*install)\b/i },
  { slug: "gutter-cleaning", pattern: /\b(gutter\s*clean(?:ing)?|gutter\s*flush|clean(?:ed|ing)?(?:\s+\w+){0,3}\s+gutters?|flush(?:ed|ing)?(?:\s+\w+){0,3}\s+gutters?)\b/i },
  { slug: "gutter-installation", pattern: /\b(gutter\s*install(?:ation)?|seamless\s*gutters?)\b/i },
  { slug: "christmas-light-takedown", pattern: /\b(light\s*takedown|takedown|remove\s+lights|light\s*removal|christmas\s*light\s*takedown)\b/i },
  { slug: "christmas-light-installation", pattern: /\b(c9|holiday\s*light|christmas\s*light|xmas\s*light|holiday\s*lighting|\blights\b)\b/i },
  { slug: "window-cleaning", pattern: /\bwindows?\b/i },
  { slug: "paver-sealing", pattern: /\b(paver\s*seal|seal(?:ing)?\s+pavers?|sand\s+and\s+seal)\b/i },
  { slug: "paver-cleaning", pattern: /\bpavers?\b/i },
  { slug: "patio-cleaning", pattern: /\bpatios?\b/i },
  { slug: "roof-wash", pattern: /\broofs?\b/i },
  { slug: "siding-wash", pattern: /\bsiding\b/i },
  { slug: "house-wash", pattern: /\b(house\s*wash|soft\s*wash)\b/i },
  { slug: "pressure-washing", pattern: /\b(pressure\s*wash|power\s*wash|\bwashing\b)\b/i },
  { slug: "commercial", pattern: /\bcommercial\b/i },
];

const TRADE = new Set<HubSlug>(HUB_SLUGS.filter((slug) => slug !== "commercial"));

export type ServiceResolution = {
  slugs: HubSlug[];
  ambiguous: boolean;
};

export function isHubSlug(value: string): value is HubSlug {
  return (HUB_SLUGS as readonly string[]).includes(value);
}

function scrubNonServices(value: string): string {
  return value.replace(NON_SERVICE, " ").replace(/\s+/g, " ").trim();
}

/** Map job type, tags, line items, and summary text onto hub slugs. Equipment names are ignored. */
export function resolveServiceRules(parts: string[]): ServiceResolution {
  const slugs: HubSlug[] = [];
  let sawGenericWash = false;
  for (const part of parts) {
    const text = scrubNonServices(part || "");
    if (!text) continue;
    let matchedTrade = false;
    for (const rule of RULES) {
      if (!rule.pattern.test(text)) continue;
      rule.pattern.lastIndex = 0;
      if (rule.slug === "pressure-washing" && /^\s*washing\s*$/i.test(text)) {
        sawGenericWash = true;
        continue;
      }
      if (!slugs.includes(rule.slug)) slugs.push(rule.slug);
      if (TRADE.has(rule.slug)) matchedTrade = true;
    }
    if (!matchedTrade && /\bwashing\b/i.test(text)) sawGenericWash = true;
  }
  const trades = slugs.filter((slug) => TRADE.has(slug));
  if (sawGenericWash && !trades.some((slug) => ["roof-wash", "house-wash", "siding-wash", "pressure-washing"].includes(slug))) {
    if (!slugs.includes("pressure-washing")) slugs.push("pressure-washing");
  }
  const ambiguous = trades.length === 0 || (trades.length === 1 && trades[0] === "pressure-washing" && sawGenericWash && parts.some((part) => scrubNonServices(part) && !/\bwashing\b/i.test(part)));
  const onlyGeneric = trades.length === 0;
  return { slugs, ambiguous: onlyGeneric || ambiguous };
}

export function serviceLabel(slug: string): string {
  return PROJECT_SERVICES.find((item) => item.slug === slug)?.label || slug;
}

export function titleFromServices(slugs: HubSlug[], town: string): string {
  const trades = slugs.filter((slug) => TRADE.has(slug));
  const place = town.trim() || "Rhode Island";
  if (trades.length === 0) return `Project in ${place}`;
  if (trades.includes("gutter-cleaning") && trades.includes("gutter-guards") && trades.length === 2) {
    return `Gutter Cleaning & Guards in ${place}`;
  }
  if (trades.length === 2) {
    return `${serviceLabel(trades[0])} & ${serviceLabel(trades[1])} in ${place}`;
  }
  return `${serviceLabel(trades[0])} in ${place}`;
}

export type ServiceGuess = { slug: HubSlug; confidence: number };

export function parseServiceGuess(text: string): ServiceGuess | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const data = JSON.parse(text.slice(start, end + 1)) as { slug?: unknown; confidence?: unknown };
    const slug = typeof data.slug === "string" ? data.slug.trim() : "";
    if (!isHubSlug(slug)) return null;
    const confidence = Math.min(1, Math.max(0, Number(data.confidence)));
    return { slug, confidence: Number.isFinite(confidence) ? confidence : 0 };
  } catch {
    return null;
  }
}

export async function guessServiceWithGrok(input: {
  lines: string[];
  summary: string;
  images?: Buffer[];
  fetcher?: typeof fetch;
}): Promise<ServiceGuess | null> {
  const key = process.env.XAI_API_KEY?.trim();
  if (!key) return null;
  const model = process.env.XAI_VISION_MODEL?.trim() || process.env.XAI_MODEL?.trim() || "grok-4.7";
  const content: unknown[] = [
    {
      type: "text",
      text: `Pick the one primary Downspout service for this job. Reply with JSON only: {"slug":"<one of the allowed slugs>","confidence":0.0}. Allowed slugs: ${HUB_SLUGS.join(", ")}. Never invent a slug. Ignore equipment, rentals, travel, fuel, disposal, permits, discounts, deposits, and the words Exterior service. Line items: ${input.lines.join(" | ") || "none"}. Summary: ${input.summary.slice(0, 800) || "none"}.`,
    },
  ];
  for (const image of (input.images || []).slice(0, 4)) {
    content.push({
      type: "image_url",
      image_url: { url: `data:image/jpeg;base64,${image.toString("base64")}`, detail: "low" },
    });
  }
  const fetcher = input.fetcher || fetch;
  const response = await fetcher("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0,
      reasoning_effort: "low",
      messages: [{ role: "user", content }],
    }),
  });
  if (!response.ok) return null;
  const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  return parseServiceGuess(data.choices?.[0]?.message?.content || "");
}
