import { PROJECT_SERVICES } from "./services";
import { estimateVisionCostUsd } from "./vision";
import { chargeVisionUsd, visionCallAllowed } from "./vision-budget";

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

/** Slugs that still carry an equipment or internal Housecall Pro name. */
const EQUIPMENT_SLUG =
  /(?:^|-)(?:boom-lift|scissor-lift|lift-rental|pipeline-automation|trip-charge|travel-charge|travel|fuel|disposal|permit|discount|service-plan|deposit|exterior-service)(?:-|$)/i;

type Rule = { slug: HubSlug; pattern: RegExp };

/**
 * One service per text. Specific work wins, and bare location words do not:
 * "lights along the roof and windows" is Christmas lights, not a roof or window wash.
 */
const RULES: Rule[] = [
  { slug: "gutter-guards", pattern: /\b(gutter\s*guards?|leaf\s*guards?|leaf\s*filter|gutter\s*guard\s*install)\b/i },
  { slug: "gutter-cleaning", pattern: /\b(gutter\s*clean(?:ing)?|gutter\s*flush|clean(?:ed|ing)?(?:\s+\w+){0,4}\s+gutters?|flush(?:ed|ing)?(?:\s+\w+){0,4}\s+gutters?)\b/i },
  { slug: "gutter-installation", pattern: /\b(gutter\s*install(?:ation)?|seamless\s*gutters?)\b/i },
  { slug: "christmas-light-takedown", pattern: /$^/ },
  { slug: "christmas-light-installation", pattern: /$^/ },
  { slug: "window-cleaning", pattern: /\b(window\s*clean(?:ing)?|window\s*wash(?:ing)?|clean(?:ed|ing)?(?:\s+\w+){0,3}\s+windows?|wash(?:ed|ing)?(?:\s+\w+){0,3}\s+windows?)\b/i },
  { slug: "paver-sealing", pattern: /\b(paver\s*seal|seal(?:ing)?\s+pavers?|sand\s+and\s+seal)\b/i },
  { slug: "paver-cleaning", pattern: /\b(paver\s*clean(?:ing)?|clean(?:ed|ing)?(?:\s+\w+){0,3}\s+pavers?|\bpavers?\b)/i },
  { slug: "patio-cleaning", pattern: /\b(patio\s*clean(?:ing)?|clean(?:ed|ing)?(?:\s+\w+){0,3}\s+patios?|\bpatios?\b)/i },
  { slug: "roof-wash", pattern: /\b(roof\s*wash(?:ing)?|roof\s*clean(?:ing)?|wash(?:ed|ing)?(?:\s+\w+){0,4}\s+roofs?)\b/i },
  { slug: "siding-wash", pattern: /\b(siding\s*wash(?:ing)?|wash(?:ed|ing)?(?:\s+\w+){0,3}\s+siding|\bsiding\b)/i },
  { slug: "house-wash", pattern: /\b(house\s*wash|soft\s*wash)\b/i },
  { slug: "pressure-washing", pattern: /\b(pressure\s*wash|power\s*wash|\bwashing\b)\b/i },
  { slug: "commercial", pattern: /\bcommercial\b/i },
];

const TRADE = new Set<HubSlug>(HUB_SLUGS.filter((slug) => slug !== "commercial"));

export type ServiceResolution = {
  /** Primary service first. That slug is the one the title leads with. */
  slugs: HubSlug[];
  ambiguous: boolean;
};

export type ServiceSources = {
  jobType?: string;
  tags?: string[];
  lineItems?: string[];
  summary?: string;
};

export function isHubSlug(value: string): value is HubSlug {
  return (HUB_SLUGS as readonly string[]).includes(value);
}

export function slugHasEquipmentName(slug: string): boolean {
  return EQUIPMENT_SLUG.test(slug);
}

function scrubNonServices(value: string): string {
  return value.replace(NON_SERVICE, " ").replace(/\s+/g, " ").trim();
}

const LIGHTS_CONTEXT = /\b(christmas|xmas|holiday|lights?|lighting)\b/i;
const TAKEDOWN_WORD = /\b(take[\s-]*downs?|remov(?:e|ed|al|ing)|pull[\s-]*down|storage)\b/i;
const INSTALL_WORD = /\b(?<!un)(install(?:ation|ing|ed)?|set[\s-]*up|hung|hanging|put[\s-]*up)\b/i;

export type LightWork = "takedown" | "installation" | "none";

/** One field. Takedown wins only when that same text is not an install. */
export function lightWorkFromText(value: string): LightWork {
  const text = scrubNonServices(value || "");
  if (!text || !LIGHTS_CONTEXT.test(text)) return "none";
  const takedown = TAKEDOWN_WORD.test(text);
  const install = INSTALL_WORD.test(text);
  if (takedown && !install) return "takedown";
  return "installation";
}

export function textHasInstallWording(value: string): boolean {
  const text = scrubNonServices(value || "");
  return Boolean(text && LIGHTS_CONTEXT.test(text) && INSTALL_WORD.test(text));
}

/**
 * Takedown if any signal says so. Otherwise installation.
 * Jan 1–Apr 30 with no install wording is takedown only when the caller says the job is lights-only.
 */
export function lightSignals(texts: string[]): { takedown: boolean; installation: boolean; installWording: boolean } {
  let takedown = false;
  let installation = false;
  let installWording = false;
  for (const text of texts) {
    if (textHasInstallWording(text)) installWording = true;
    const role = lightWorkFromText(text);
    if (role === "takedown") takedown = true;
    if (role === "installation") installation = true;
  }
  return { takedown, installation, installWording };
}

/** True for Jan 1 through Apr 30 in America/New_York. */
export function isLightTakedownSeason(iso: string | null | undefined): boolean {
  const time = Date.parse(iso || "");
  if (!Number.isFinite(time)) return false;
  const month = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "numeric" }).format(new Date(time)));
  return month >= 1 && month <= 4;
}

type Hit = { slug: HubSlug | null; genericWash: boolean; commercial: boolean };

/** The single best service in one piece of text. Equipment phrases are removed first. */
function bestService(value: string): Hit {
  const text = scrubNonServices(value || "");
  if (!text) return { slug: null, genericWash: false, commercial: false };
  let commercial = false;
  let genericWash = false;
  for (const rule of RULES) {
    if (rule.slug === "christmas-light-takedown" || rule.slug === "christmas-light-installation") {
      const role = lightWorkFromText(text);
      const slug = role === "takedown" ? "christmas-light-takedown" : role === "installation" ? "christmas-light-installation" : null;
      if (slug !== rule.slug) continue;
      return { slug, genericWash, commercial };
    }
    if (!rule.pattern.test(text)) continue;
    if (rule.slug === "commercial") {
      commercial = true;
      continue;
    }
    if (rule.slug === "pressure-washing" && /^\s*washing\s*$/i.test(text)) {
      genericWash = true;
      continue;
    }
    return { slug: rule.slug, genericWash, commercial };
  }
  return { slug: null, genericWash: genericWash || /\bwashing\b/i.test(text), commercial };
}

function pushTrade(into: HubSlug[], slug: HubSlug | null) {
  if (slug && TRADE.has(slug) && !into.includes(slug)) into.push(slug);
}

/**
 * Primary service comes from the job type, then tags, then a billed line item, then the summary.
 * Extra services are added only when their own line item is a real service. Summary words and
 * equipment names never become a second service.
 */
export function resolveServiceRules(input: ServiceSources | string[]): ServiceResolution {
  const sources: ServiceSources = Array.isArray(input) ? { summary: input.filter(Boolean).join("\n") } : input;
  let genericWash = false;
  let commercial = false;
  const note = (hit: Hit) => {
    if (hit.genericWash) genericWash = true;
    if (hit.commercial) commercial = true;
  };

  const jobHit = bestService(sources.jobType || "");
  note(jobHit);
  const tagSlugs: HubSlug[] = [];
  for (const tag of sources.tags || []) {
    const hit = bestService(tag);
    note(hit);
    pushTrade(tagSlugs, hit.slug);
  }
  const lineSlugs: HubSlug[] = [];
  for (const line of sources.lineItems || []) {
    const hit = bestService(line);
    note(hit);
    pushTrade(lineSlugs, hit.slug);
  }
  const summaryHit = bestService(sources.summary || "");
  note(summaryHit);

  const primary = (jobHit.slug && TRADE.has(jobHit.slug) ? jobHit.slug : null) || tagSlugs[0] || lineSlugs[0] || (summaryHit.slug && TRADE.has(summaryHit.slug) ? summaryHit.slug : null);
  const slugs: HubSlug[] = [];
  if (primary) slugs.push(primary);
  for (const slug of lineSlugs) {
    if (!slugs.includes(slug)) slugs.push(slug);
  }
  const trades = slugs.filter((slug) => TRADE.has(slug));
  if (trades.length === 2 && trades.includes("gutter-cleaning") && trades.includes("gutter-guards")) {
    const extra = slugs.filter((slug) => slug !== "gutter-cleaning" && slug !== "gutter-guards");
    slugs.splice(0, slugs.length, "gutter-cleaning", "gutter-guards", ...extra);
  }
  if (!trades.length && genericWash) slugs.unshift("pressure-washing");
  if (commercial && !slugs.includes("commercial")) slugs.push("commercial");
  const resolvedTrades = slugs.filter((slug) => TRADE.has(slug));
  const ambiguous = resolvedTrades.length === 0 || (genericWash && resolvedTrades.length === 1 && resolvedTrades[0] === "pressure-washing" && !lineSlugs.length && !tagSlugs.length && !(jobHit.slug && TRADE.has(jobHit.slug)));
  return { slugs, ambiguous };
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
  const estimate = estimateVisionCostUsd(Math.min(4, input.images?.length || 0));
  if (!visionCallAllowed(estimate)) return null;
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
  chargeVisionUsd(estimate);
  const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  return parseServiceGuess(data.choices?.[0]?.message?.content || "");
}
