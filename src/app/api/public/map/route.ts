import { corsPreflight, json, publicBase } from "@/lib/http";
import { listMapPins } from "@/lib/jobs";
import { ensureReady } from "@/lib/ready";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsPreflight();
}

export async function GET(req: Request) {
  await ensureReady();
  const url = new URL(req.url);
  const payload = listMapPins({
    base: publicBase(req),
    town: url.searchParams.get("town") || undefined,
    service: url.searchParams.get("service") || undefined,
  });
  return json(payload, 200, true);
}
