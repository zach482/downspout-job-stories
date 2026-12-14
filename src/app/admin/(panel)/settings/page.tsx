import { headers } from "next/headers";
import { SettingsPanel } from "@/components/admin/settings-panel";
import { canonicalBase } from "@/lib/http";
import { listTowns, statusCounts } from "@/lib/jobs";
import { PROJECT_SERVICES } from "@/lib/services";
import { googleConnected, googleOauthConfigured } from "@/lib/google-reviews";
import { getSettings } from "@/lib/settings";
import { ensureReady } from "@/lib/ready";
import { latestSyncRun, syncInProgress } from "@/lib/sync";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  await ensureReady();
  const headerList = await headers();
  const host = headerList.get("x-forwarded-host") || headerList.get("host");
  const proto =
    headerList.get("x-forwarded-proto") ||
    (host && (host.includes("localhost") || host.startsWith("127.")) ? "http" : "https");
  const appUrl = host ? `${proto}://${host}` : canonicalBase();
  const settings = getSettings();
  return (
    <>
      <p className="kicker">Integration</p>
      <h1 className="display" style={{ marginTop: 0 }}>
        Settings
      </h1>
      <SettingsPanel
        settings={settings}
        sync={latestSyncRun()}
        syncRunning={syncInProgress()}
        hcpConfigured={Boolean(process.env.HOUSECALL_PRO_API_KEY)}
        webhookConfigured={Boolean(process.env.HOUSECALL_PRO_WEBHOOK_SECRET)}
        googleMapsConfigured={Boolean(process.env.GOOGLE_MAPS_API_KEY)}
        companyCamConfigured={Boolean(process.env.COMPANYCAM_API_TOKEN)}
        googleOauthConfigured={googleOauthConfigured()}
        googleConnected={googleConnected()}
        placesConfigured={Boolean(process.env.GOOGLE_PLACES_API_KEY && process.env.GOOGLE_PLACE_ID)}
        appUrl={appUrl}
        webhookUrl={`${appUrl}/api/webhooks/housecallpro`}
        towns={listTowns()}
        services={PROJECT_SERVICES.map(({ slug, label }) => ({ slug, label }))}
        counts={statusCounts()}
        businessAddress={settings.address}
      />
    </>
  );
}
