import { isAdminRequest } from "@/lib/auth";
import { json, publicBase, unauthorized } from "@/lib/http";
import { approveSummary, getAdminJob, saveDraftSummary } from "@/lib/jobs";
import { ensureReady } from "@/lib/ready";
import { generateSummary } from "@/lib/summary";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  await ensureReady();
  if (!isAdminRequest(req)) return unauthorized();
  const { id } = await context.params;
  const job = getAdminJob(id, publicBase(req));
  if (!job) return json({ error: "Not found" }, 404);
  const body = (await req.json().catch(() => ({}))) as { approve?: boolean; summary?: string };
  if (body.approve) {
    if (body.summary) saveDraftSummary(id, body.summary);
    approveSummary(id);
    return json({ job: getAdminJob(id, publicBase(req)) });
  }
  const generated = body.summary
    ? { text: body.summary, model: "template" as const }
    : await generateSummary({
        title: job.title,
        town: job.town,
        neighborhood: job.neighborhood,
        state: job.state,
        serviceLabels: job.serviceLabels,
        description: job.description,
        hcpJobType: job.hcpJobType,
      });
  saveDraftSummary(id, generated.text);
  return json({ job: getAdminJob(id, publicBase(req)), model: generated.model });
}
