import { COMPANY } from "@/lib/constants";
import { corsPreflight, json } from "@/lib/http";
import { ensureReady } from "@/lib/ready";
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
      phone: COMPANY.phoneDisplay,
      website: COMPANY.website,
      maxZoom: settings.maxZoom,
      ctaUrl: settings.ctaUrl,
      ctaLabel: settings.ctaLabel,
      mapProvider: googleMapsApiKey ? "google" : "osm",
      googleMapsApiKey,
    },
    200,
    true,
  );
}
