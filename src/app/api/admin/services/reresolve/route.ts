import { isAdminRequest } from "@/lib/auth";
import { json, unauthorized } from "@/lib/http";
import { reresolveAllServices } from "@/lib/jobs";
import { ensureReady } from "@/lib/ready";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  await ensureReady();
  if (!isAdminRequest(req)) return unauthorized();
  const result = await reresolveAllServices();
  return json(result);
}
