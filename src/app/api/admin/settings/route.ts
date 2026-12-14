import { isAdminRequest } from "@/lib/auth";
import { diskUsage } from "@/lib/disk";
import { canonicalBase, json, unauthorized } from "@/lib/http";
import { deleteDemoJobs, listTowns, publishedServices, statusCounts } from "@/lib/jobs";
import { ensureReady } from "@/lib/ready";
import { getSettings, updateSettings } from "@/lib/settings";
import { latestSyncRun, syncInProgress } from "@/lib/sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function payload() {
  const base = canonicalBase();
  return {
    settings: getSettings(),
    sync: latestSyncRun(),
    syncRunning: syncInProgress(),
    hcpConfigured: Boolean(process.env.HOUSECALL_PRO_API_KEY),
    webhookConfigured: Boolean(process.env.HOUSECALL_PRO_WEBHOOK_SECRET),
    googleMapsConfigured: Boolean(process.env.GOOGLE_MAPS_API_KEY),
    appUrl: base,
    webhookUrl: `${base}/api/webhooks/housecallpro`,
    towns: listTowns(),
    services: publishedServices(),
    counts: statusCounts(),
    disk: diskUsage(),
  };
}

export async function GET(req: Request) {
  await ensureReady();
  if (!isAdminRequest(req)) return unauthorized();
  return json(payload());
}

export async function PUT(req: Request) {
  await ensureReady();
  if (!isAdminRequest(req)) return unauthorized();
  const body = (await req.json()) as {
    privacyOffsetFeet?: number;
    maxZoom?: number;
    autoPublish?: boolean;
    ctaUrl?: string;
    ctaLabel?: string;
    phone?: string;
    companyCamEnabled?: boolean;
  };
  updateSettings({
    privacyOffsetFeet: body.privacyOffsetFeet,
    maxZoom: body.maxZoom,
    autoPublish: body.autoPublish,
    ctaUrl: body.ctaUrl,
    ctaLabel: body.ctaLabel,
    phone: body.phone,
    companyCamEnabled: body.companyCamEnabled,
  });
  return json(payload());
}

export async function DELETE(req: Request) {
  await ensureReady();
  if (!isAdminRequest(req)) return unauthorized();
  const removed = await deleteDemoJobs();
  return json({ removed, ...payload() });
}
