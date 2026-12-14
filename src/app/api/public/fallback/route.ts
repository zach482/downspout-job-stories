import { canonicalBase, corsPreflight } from "@/lib/http";
import { listPublicCards } from "@/lib/jobs";
import { ensureReady } from "@/lib/ready";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function OPTIONS() {
  return corsPreflight();
}

export async function GET(req: Request) {
  await ensureReady();
  const url = new URL(req.url);
  const jobs = listPublicCards({
    base: canonicalBase(),
    town: url.searchParams.get("town") || undefined,
    service: url.searchParams.get("service") || undefined,
    limit: 8,
    showcaseOnly: url.searchParams.get("featured") === "1",
  });
  const items = jobs
    .map(
      (job) =>
        `<li><a href="${escapeHtml(job.href)}">${escapeHtml(job.title)}</a> — ${escapeHtml(job.locationLabel)}. ${escapeHtml(job.excerpt)}</li>`,
    )
    .join("");
  const html = `<ul>${items}</ul>`;
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "access-control-allow-origin": "*",
      "cache-control": "public, max-age=300",
    },
  });
}
