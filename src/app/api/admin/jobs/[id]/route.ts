import { isAdminRequest } from "@/lib/auth";
import { json, publicBase, unauthorized } from "@/lib/http";
import { getAdminJob, updateAdminJob, ValidationError, type AdminUpdate } from "@/lib/jobs";
import { ensureReady } from "@/lib/ready";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  await ensureReady();
  if (!isAdminRequest(req)) return unauthorized();
  const { id } = await context.params;
  const job = getAdminJob(id, publicBase(req));
  if (!job) return json({ error: "Not found" }, 404);
  return json({ job });
}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  await ensureReady();
  if (!isAdminRequest(req)) return unauthorized();
  const { id } = await context.params;
  let body: AdminUpdate;
  try {
    body = (await req.json()) as AdminUpdate;
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  try {
    const job = updateAdminJob(id, body, publicBase(req));
    return json({ job });
  } catch (error) {
    if (error instanceof ValidationError) return json({ error: error.message }, 400);
    throw error;
  }
}
