import { projectHubJson, projectHubPreflight } from "@/lib/http";
import { featuredQuery, listHubServices } from "@/lib/jobs";
import { ensureReady } from "@/lib/ready";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return projectHubPreflight(req);
}

export async function GET(req: Request) {
  await ensureReady();
  const query = featuredQuery(new URL(req.url));
  return projectHubJson({ services: listHubServices({ includeExamples: query.includeExamples }) }, req);
}
