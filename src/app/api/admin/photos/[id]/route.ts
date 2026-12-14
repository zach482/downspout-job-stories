import { isAdminRequest } from "@/lib/auth";
import { json, publicBase, unauthorized } from "@/lib/http";
import { applyPhotoAction } from "@/lib/jobs";
import { ensureReady } from "@/lib/ready";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ACTIONS = new Set(["before", "after", "general", "hero", "hide", "unhide"]);

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  await ensureReady();
  if (!isAdminRequest(req)) return unauthorized();
  const { id } = await context.params;
  const body = (await req.json().catch(() => ({}))) as { action?: string };
  if (!body.action || !ACTIONS.has(body.action)) return json({ error: "Unknown photo action" }, 400);
  const photos = applyPhotoAction(
    id,
    body.action as "before" | "after" | "general" | "hero" | "hide" | "unhide",
    publicBase(req),
  );
  if (!photos) return json({ error: "Photo not found" }, 404);
  return json({ photos });
}
