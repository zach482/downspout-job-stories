import { corsPreflight, json, publicBase } from "@/lib/http";
import { getPublishedStory } from "@/lib/jobs";
import { ensureReady } from "@/lib/ready";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsPreflight();
}

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  await ensureReady();
  const { id } = await context.params;
  const story = getPublishedStory(id, publicBase(req));
  if (!story) return json({ error: "Not found" }, 404, true);
  return json({ job: story }, 200, true);
}
