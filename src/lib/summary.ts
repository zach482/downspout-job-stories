import { chargeVisionUsd, visionCallAllowed } from "./vision-budget";

export type SummaryInput = {
  title: string;
  town: string;
  neighborhood: string;
  state: string;
  serviceLabels: string[];
  description: string;
  hcpJobType: string | null;
};

export function templateSummary(input: SummaryInput): string {
  const place = input.neighborhood?.trim() ? `${input.neighborhood}, ${input.town}` : input.town;
  const service = input.serviceLabels.find((label) => label !== "Residential" && label !== "Commercial") || input.hcpJobType || "exterior work";
  const home =
    input.serviceLabels.includes("Commercial") ? "a commercial property" : "a home";
  const problem = problemFor(service);
  const result = resultFor(service);
  return [
    `In ${place}, ${input.state}, the crew took on ${service.toLowerCase()} at ${home}.`,
    problem,
    `The visit followed Downspout’s usual method for this work, then the crew rinsed and checked the result before leaving.`,
    result,
  ].join(" ");
}

function problemFor(service: string): string {
  const value = service.toLowerCase();
  if (value.includes("roof")) return "Algae and dark streaks had built up on the roof.";
  if (value.includes("gutter")) return "Debris was holding water in the gutters.";
  if (value.includes("window")) return "The glass had film and water spots.";
  if (value.includes("paver") || value.includes("patio")) return "The hardscape had dulled and the joints needed attention.";
  if (value.includes("light")) return "The house needed a seasonal lighting plan the owners would not have to climb for.";
  return "The exterior had the usual Rhode Island buildup of weather, shade, and salt air.";
}

function resultFor(service: string): string {
  const value = service.toLowerCase();
  if (value.includes("roof")) return "The shingles were left clean without a high-pressure blast.";
  if (value.includes("gutter")) return "Water dropped freely at the downspouts again.";
  if (value.includes("window")) return "The glass was left streak-free.";
  if (value.includes("paver") || value.includes("patio")) return "The surface color and joints read as finished again.";
  if (value.includes("light")) return "The lines were even and the takedown was already on the calendar.";
  return "The exterior looked cared for when the crew packed up.";
}

export async function generateSummary(input: SummaryInput): Promise<{ text: string; model: "template" | "grok" }> {
  const key = process.env.XAI_API_KEY?.trim();
  if (!key || !visionCallAllowed(0.004)) return { text: templateSummary(input), model: "template" };
  const model = process.env.XAI_MODEL?.trim() || "grok-3";
  const response = await fetch("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      messages: [
        {
          role: "system",
          content:
            "Write a 2 to 4 sentence project summary for a home-services portfolio. Use only the facts given. Name the town or neighborhood, the kind of property, the problem, what the crew did, and the result. Do not invent a street address, customer name, phone number, or email.",
        },
        { role: "user", content: JSON.stringify(input) },
      ],
    }),
  });
  if (!response.ok) return { text: templateSummary(input), model: "template" };
  chargeVisionUsd(0.004);
  const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) return { text: templateSummary(input), model: "template" };
  return { text: text.slice(0, 1200), model: "grok" };
}
