import { chargeVisionUsd, visionCallAllowed } from "./vision-budget";

export const DEFAULT_VISION_MODEL = "grok-4.7";
export const VISION_ENDPOINT = "https://api.x.ai/v1/chat/completions";

/** grok-4.7 prices from the xAI pricing page. Image tokens use detail:"low". */
export const VISION_INPUT_USD_PER_MILLION = 2;
export const VISION_OUTPUT_USD_PER_MILLION = 6;
/** Low-detail images are the cheap end of xAI's 256–1792 image-token range. */
export const LOW_DETAIL_IMAGE_TOKENS = 256;
const ESTIMATED_PROMPT_TEXT_TOKENS = 700;
const ESTIMATED_COMPLETION_TOKENS = 400;

export type VisionLabel = "before" | "after" | "during" | "other";

export type VisionBox = {
  flag: "house_number" | "license_plate" | "face";
  x: number;
  y: number;
  w: number;
  h: number;
};

export type VisionReview = {
  label: "before" | "after" | "other";
  flags: string[];
};

export type ClassifiedPhoto = {
  index: number;
  label: VisionLabel;
  flags: string[];
  boxes: VisionBox[];
  note: string;
};

export type JobVision = {
  photos: ClassifiedPhoto[];
  pair: {
    beforeIndex: number | null;
    afterIndex: number | null;
    heroIndex: number | null;
    confidence: number;
    reason: string;
  } | null;
  usage: { promptTokens: number; completionTokens: number } | null;
};

export function visionModel(): string {
  return process.env.XAI_VISION_MODEL?.trim() || DEFAULT_VISION_MODEL;
}

/** One vision request per job. 500 jobs × 12 candidate photos is about $4.97 at grok-4.7 rates. */
export function estimateSyncVisionCost(jobs = 500, photosPerJob = 12): number {
  return Math.round(jobs * estimateVisionCostUsd(photosPerJob) * 100) / 100;
}

export function estimateVisionCostUsd(photoCount: number, promptTokens?: number, completionTokens?: number): number {
  const input = promptTokens ?? photoCount * LOW_DETAIL_IMAGE_TOKENS + ESTIMATED_PROMPT_TEXT_TOKENS;
  const output = completionTokens ?? ESTIMATED_COMPLETION_TOKENS;
  const cost = (input * VISION_INPUT_USD_PER_MILLION + output * VISION_OUTPUT_USD_PER_MILLION) / 1_000_000;
  return Math.round(cost * 1_000_000) / 1_000_000;
}

export function parseVisionReply(text: string): VisionReview | null {
  const data = parseJsonObject(text);
  if (!data) return null;
  const raw = typeof data.label === "string" ? data.label : "other";
  const label = raw === "before" || raw === "after" ? raw : "other";
  const flags = [
    data.houseNumber ? "house_number" : "",
    data.licensePlate ? "license_plate" : "",
    data.face ? "face" : "",
  ].filter(Boolean);
  return { label, flags };
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const data = JSON.parse(text.slice(start, end + 1)) as unknown;
    return data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function asLabel(value: unknown): VisionLabel {
  if (value === "before" || value === "after" || value === "during" || value === "other") return value;
  return "other";
}

function asFlag(value: unknown): VisionBox["flag"] | null {
  if (value === "house_number" || value === "houseNumber") return "house_number";
  if (value === "license_plate" || value === "licensePlate") return "license_plate";
  if (value === "face") return "face";
  return null;
}

function asUnit(value: unknown): number | null {
  const number = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(number)) return null;
  return Math.min(1, Math.max(0, number));
}

function boxesOf(value: unknown): VisionBox[] {
  if (!Array.isArray(value)) return [];
  const boxes: VisionBox[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const box = item as Record<string, unknown>;
    const flag = asFlag(box.flag || box.kind);
    const x = asUnit(box.x);
    const y = asUnit(box.y);
    const w = asUnit(box.w ?? box.width);
    const h = asUnit(box.h ?? box.height);
    if (!flag || x == null || y == null || w == null || h == null || w < 0.01 || h < 0.01) continue;
    boxes.push({ flag, x, y, w: Math.min(w, 1 - x), h: Math.min(h, 1 - y) });
  }
  return boxes;
}

export function parseJobVisionReply(text: string, photoCount: number): JobVision | null {
  const data = parseJsonObject(text);
  if (!data) return null;
  const rawPhotos = Array.isArray(data.photos) ? data.photos : [];
  const photos: ClassifiedPhoto[] = [];
  for (const item of rawPhotos) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const index = Number(row.index);
    if (!Number.isInteger(index) || index < 1 || index > photoCount) continue;
    const flags = [
      ...(Array.isArray(row.flags) ? row.flags.map(asFlag) : []),
      row.houseNumber ? "house_number" : null,
      row.licensePlate ? "license_plate" : null,
      row.face ? "face" : null,
    ].filter((flag): flag is VisionBox["flag"] => Boolean(flag));
    photos.push({
      index,
      label: asLabel(row.label),
      flags: [...new Set(flags)],
      boxes: boxesOf(row.boxes),
      note: typeof row.note === "string" ? row.note.slice(0, 180) : "",
    });
  }
  if (!photos.length) return null;
  const pairRaw = data.pair && typeof data.pair === "object" ? (data.pair as Record<string, unknown>) : null;
  const indexOrNull = (value: unknown) => {
    const number = Number(value);
    return Number.isInteger(number) && number >= 1 && number <= photoCount ? number : null;
  };
  const confidence = Math.min(1, Math.max(0, Number(pairRaw?.confidence)));
  return {
    photos,
    pair: pairRaw
      ? {
          beforeIndex: indexOrNull(pairRaw.beforeIndex ?? pairRaw.before),
          afterIndex: indexOrNull(pairRaw.afterIndex ?? pairRaw.after),
          heroIndex: indexOrNull(pairRaw.heroIndex ?? pairRaw.hero),
          confidence: Number.isFinite(confidence) ? confidence : 0,
          reason: typeof pairRaw.reason === "string" ? pairRaw.reason.slice(0, 240) : "",
        }
      : null,
    usage: null,
  };
}

const PROMPT = `You compare photos from one exterior home-services job. Reply with JSON only, no markdown.
For each photo, set label to before (dirty or unfinished), after (finished work), during (crew still working), or other (screenshot, design mockup, receipt, people-only, blurry, or not useful).
Flag house_number, license_plate, or face when those are visible. Do not transcribe numbers, plates, names, or streets.
When a house number or plate is visible, add a box with x,y,w,h as fractions of the image from the top left.
Then pick the best before/after PAIR of the same angle and area, plus the hero (usually the after). confidence is 0 to 1.
{"photos":[{"index":1,"label":"before","flags":[],"boxes":[],"note":""}],"pair":{"beforeIndex":1,"afterIndex":2,"heroIndex":2,"confidence":0.8,"reason":""}}`;

export type VisionCaller = (request: {
  model: string;
  images: Buffer[];
}) => Promise<{ content: string; promptTokens?: number; completionTokens?: number }>;

export function liveVisionCaller(): VisionCaller {
  return async ({ model, images }) => {
    const key = process.env.XAI_API_KEY?.trim();
    if (!key) throw new Error("XAI_API_KEY is not set");
    const content: unknown[] = [{ type: "text", text: PROMPT }];
    images.forEach((image, index) => {
      content.push({ type: "text", text: `Photo ${index + 1}` });
      content.push({
        type: "image_url",
        image_url: { url: `data:image/jpeg;base64,${image.toString("base64")}`, detail: "low" },
      });
    });
    const response = await fetch(VISION_ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0,
        reasoning_effort: "low",
        messages: [{ role: "user", content }],
      }),
    });
    if (!response.ok) throw new Error(`Vision request failed (${response.status})`);
    const data = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    return {
      content: data.choices?.[0]?.message?.content || "",
      promptTokens: data.usage?.prompt_tokens,
      completionTokens: data.usage?.completion_tokens,
    };
  };
}

export async function classifyJobPhotos(images: Buffer[], caller: VisionCaller = liveVisionCaller()): Promise<JobVision | null> {
  if (!images.length) return null;
  const estimate = estimateVisionCostUsd(images.length);
  if (!visionCallAllowed(estimate)) return null;
  const model = visionModel();
  const result = await caller({ model, images });
  const parsed = parseJobVisionReply(result.content, images.length);
  const cost =
    result.promptTokens != null
      ? estimateVisionCostUsd(images.length, result.promptTokens, result.completionTokens || 0)
      : estimate;
  chargeVisionUsd(cost);
  if (!parsed) return null;
  parsed.usage =
    result.promptTokens != null
      ? { promptTokens: result.promptTokens, completionTokens: result.completionTokens || 0 }
      : null;
  return parsed;
}

export async function reviewPhotoWithGrok(jpeg: Buffer): Promise<VisionReview | null> {
  if (!process.env.XAI_API_KEY?.trim()) return null;
  const classified = await classifyJobPhotos([jpeg]);
  const first = classified?.photos[0];
  if (!first) return null;
  return { label: first.label === "before" || first.label === "after" ? first.label : "other", flags: first.flags };
}
