import { corsPreflight, json, publicBase } from "@/lib/http";
import { listPublicCards } from "@/lib/jobs";
import { ensureReady } from "@/lib/ready";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsPreflight();
}

export async function GET(req: Request) {
  await ensureReady();
  const url = new URL(req.url);
  const limit = Math.min(48, Math.max(1, Number(url.searchParams.get("limit") || 12)));
  const jobs = listPublicCards({
    base: publicBase(req),
    town: url.searchParams.get("town") || undefined,
    service: url.searchParams.get("service") || undefined,
    limit,
    showcaseOnly: url.searchParams.get("showcase") === "1",
  });
  return json({ jobs }, 200, true);
}
