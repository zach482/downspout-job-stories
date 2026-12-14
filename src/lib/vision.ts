export type VisionReview = {
  label: "before" | "after" | "other";
  flags: string[];
};

export function parseVisionReply(text: string): VisionReview | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const data = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
    const raw = typeof data.label === "string" ? data.label : "other";
    const label = raw === "before" || raw === "after" ? raw : "other";
    const flags = [
      data.houseNumber ? "house_number" : "",
      data.licensePlate ? "license_plate" : "",
      data.face ? "face" : "",
    ].filter(Boolean);
    return { label, flags };
  } catch {
    return null;
  }
}

export async function reviewPhotoWithGrok(jpeg: Buffer): Promise<VisionReview | null> {
  const key = process.env.XAI_API_KEY?.trim();
  if (!key) return null;
  const model = process.env.XAI_VISION_MODEL?.trim() || "grok-2-vision-1212";
  const response = await fetch("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: 'Classify this home-services photo. Reply with JSON only: {"label":"before"|"after"|"other","houseNumber":true|false,"licensePlate":true|false,"face":true|false}. label is before for a dirty or unfinished surface, after for the finished work, otherwise other. Set houseNumber, licensePlate, or face when those are visible. Do not include names, street numbers, or plate characters.',
            },
            { type: "image_url", image_url: { url: `data:image/jpeg;base64,${jpeg.toString("base64")}` } },
          ],
        },
      ],
    }),
  });
  if (!response.ok) return null;
  const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  const text = data.choices?.[0]?.message?.content || "";
  return parseVisionReply(text);
}
