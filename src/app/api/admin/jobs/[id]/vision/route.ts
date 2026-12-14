import { isAdminRequest } from "@/lib/auth";
import { json, publicBase, unauthorized } from "@/lib/http";
import { getAdminJob } from "@/lib/jobs";
import { approveSuggestedPair, rebuildComposites } from "@/lib/pairing";
import { ensureReady } from "@/lib/ready";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  await ensureReady();
  if (!isAdminRequest(req)) return unauthorized();
  const { id } = await context.params;
  const body = (await req.json().catch(() => ({}))) as { action?: string };
  if (body.action === "rebuild") {
    await rebuildComposites(id);
  } else if (body.action === "approve") {
    const result = await approveSuggestedPair(id);
    if (!result.ok) return json({ error: result.error }, 400);
  } else {
    return json({ error: "Unknown vision action" }, 400);
  }
  const job = getAdminJob(id, publicBase(req));
  if (!job) return json({ error: "Job not found" }, 404);
  return json({ job });
}
