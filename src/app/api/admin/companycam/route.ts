import { isAdminRequest } from "@/lib/auth";
import { pullCompanyCamPhotos } from "@/lib/companycam";
import { json, unauthorized } from "@/lib/http";
import { ensureReady } from "@/lib/ready";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  await ensureReady();
  if (!isAdminRequest(req)) return unauthorized();
  if (!process.env.COMPANYCAM_API_TOKEN?.trim()) {
    return json({ error: "COMPANYCAM_API_TOKEN is not set." }, 400);
  }
  const result = await pullCompanyCamPhotos();
  return json(result);
}
