import { ensureReady } from "@/lib/ready";
import { handleWebhook } from "@/lib/sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  await ensureReady();
  const rawBody = await req.text();
  const result = await handleWebhook(
    rawBody,
    req.headers.get("api-timestamp"),
    req.headers.get("api-signature"),
  );
  return Response.json(result.body, { status: result.status });
}
