import { corsPreflight, json, publicBase } from "@/lib/http";
import { searchPublic } from "@/lib/jobs";
import { ensureReady } from "@/lib/ready";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsPreflight();
}

export async function GET(req: Request) {
  await ensureReady();
  const url = new URL(req.url);
  const query = url.searchParams.get("q") || "";
  return json({ query, jobs: searchPublic(query, publicBase(req)) }, 200, true);
}
