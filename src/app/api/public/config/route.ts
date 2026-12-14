import { COMPANY } from "@/lib/constants";
import { corsPreflight, json } from "@/lib/http";
import { phoneE164 } from "@/lib/phone";
import { ensureReady } from "@/lib/ready";
import { JOB_TYPE_FILTERS } from "@/lib/services";
import { getSettings } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsPreflight();
}

export async function GET() {
  await ensureReady();
  const settings = getSettings();
  const googleMapsApiKey = process.env.GOOGLE_MAPS_API_KEY?.trim() || null;
  return json(
    {
      companyName: COMPANY.name,
      phone: settings.phone,
      phoneE164: phoneE164(settings.phone),
      website: COMPANY.website,
      maxZoom: settings.maxZoom,
      ctaUrl: settings.ctaUrl,
      ctaLabel: settings.ctaLabel,
      mapProvider: googleMapsApiKey ? "google" : "osm",
      googleMapsApiKey,
      companyCamConfigured: Boolean(process.env.COMPANYCAM_API_TOKEN),
      jobTypes: JOB_TYPE_FILTERS.map(({ slug, label, icon }) => ({ slug, label, icon })),
    },
    200,
    true,
  );
}
