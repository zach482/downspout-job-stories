import { getDb } from "@/lib/db";
import { ensureReady } from "@/lib/ready";
import { readStoredObject } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  await ensureReady();
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const row = getDb().prepare(`SELECT storage_key FROM photos WHERE id = ?`).get(id) as
    | { storage_key: string }
    | undefined;
  if (!row) return new Response("Not found", { status: 404 });
  const file = await readStoredObject(row.storage_key);
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file.body), {
    headers: {
      "content-type": file.contentType,
      "cache-control": "public, max-age=31536000, immutable",
      "access-control-allow-origin": "*",
      "x-content-type-options": "nosniff",
    },
  });
}
