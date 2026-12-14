import { projectHubJson, projectHubPreflight, publicBase } from "@/lib/http";
import { featuredQuery, listFeaturedProjects } from "@/lib/jobs";
import { ensureReady } from "@/lib/ready";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return projectHubPreflight(req);
}

export async function GET(req: Request) {
  await ensureReady();
  const url = new URL(req.url);
  const query = featuredQuery(url);
  const projects = listFeaturedProjects({
    base: publicBase(req),
    town: query.town,
    service: query.service,
    limit: query.limit,
    includeExamples: query.includeExamples,
  });
  return projectHubJson({ projects }, req);
}
