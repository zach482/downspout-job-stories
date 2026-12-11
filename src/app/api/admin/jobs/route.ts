import { isAdminRequest } from "@/lib/auth";
import { json, publicBase, unauthorized } from "@/lib/http";
import { listAdminJobs, type JobStatus } from "@/lib/jobs";
import { ensureReady } from "@/lib/ready";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  await ensureReady();
  if (!isAdminRequest(req)) return unauthorized();
  const url = new URL(req.url);
  const status = url.searchParams.get("status") || "draft";
  const allowed: JobStatus[] = ["draft", "published", "hidden"];
  const filter = allowed.includes(status as JobStatus) ? (status as JobStatus) : "draft";
  return json({ jobs: listAdminJobs(filter, publicBase(req)) });
}
