"use client";

import { useMemo, useState } from "react";

type SyncRun = {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  status: string;
  trigger: string;
  jobsSeen: number;
  jobsUpserted: number;
  photosSaved: number;
  error: string | null;
} | null;

type Props = {
  settings: {
    privacyOffsetFeet: number;
    maxZoom: number;
    autoPublish: boolean;
    ctaUrl: string;
    ctaLabel: string;
    phone: string;
    companyCamEnabled: boolean;
  };
  sync: SyncRun;
  syncRunning: boolean;
  hcpConfigured: boolean;
  webhookConfigured: boolean;
  googleMapsConfigured: boolean;
  companyCamConfigured: boolean;
  googleOauthConfigured: boolean;
  googleConnected: boolean;
  placesConfigured: boolean;
  appUrl: string;
  webhookUrl: string;
  businessAddress: { street: string; locality: string; region: string; postalCode: string };
  towns: { slug: string; name: string }[];
  services: { slug: string; label: string }[];
  counts: { draft: number; published: number; hidden: number };
  visionSpendUsd: number;
  visionCapUsd: number;
};

export function SettingsPanel(props: Props) {
  const [settings, setSettings] = useState(props.settings);
  const [sync, setSync] = useState(props.sync);
  const [running, setRunning] = useState(props.syncRunning);
  const [message, setMessage] = useState("");
  const [town, setTown] = useState("");
  const [service, setService] = useState("");
  const [limit, setLimit] = useState("");
  const [widget, setWidget] = useState("ds-job-map");
  const origin = props.appUrl;

  const snippet = useMemo(() => {
    const attrs = [`id="${widget}"`];
    if (town) attrs.push(`data-town="${town}"`);
    if (service) attrs.push(`data-service="${service}"`);
    if (limit) attrs.push(`data-limit="${limit}"`);
    return `<div ${attrs.join(" ")}></div>\n<script src="${origin}/widget/loader.js" async></script>`;
  }, [widget, town, service, limit, origin]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    const response = await fetch("/api/admin/settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(settings),
    });
    const body = await response.json();
    if (!response.ok) {
      setMessage(body.error || "Could not save settings.");
      return;
    }
    setSettings(body.settings);
    setMessage("Settings saved. Offset changes apply to every public pin immediately.");
  }

  async function reresolveServices() {
    setMessage("");
    const response = await fetch("/api/admin/services/reresolve", { method: "POST" });
    const body = await response.json();
    setMessage(response.ok ? `Updated ${body.updated || 0} titles. Skipped ${body.skipped || 0} staff overrides.` : body.error || "Could not re-resolve services.");
  }

  async function syncNow() {
    setMessage("");
    const response = await fetch("/api/admin/sync", { method: "POST" });
    const body = await response.json();
    if (!response.ok) {
      setMessage(body.error || "Sync did not start.");
      return;
    }
    setRunning(true);
    setSync(body.run);
    const timer = window.setInterval(async () => {
      const status = await fetch("/api/admin/sync");
      const next = await status.json();
      setSync(next.run);
      setRunning(next.running);
      if (!next.running) window.clearInterval(timer);
    }, 2000);
  }

  async function syncGoogle() {
    setMessage("");
    const response = await fetch("/api/admin/google/sync", { method: "POST" });
    const body = await response.json();
    setMessage(response.ok ? `Imported ${body.imported || 0} Google reviews (${body.source}).` : body.error || "Google sync failed.");
  }

  async function pullCompanyCam() {
    setMessage("");
    const response = await fetch("/api/admin/companycam", { method: "POST" });
    const body = await response.json();
    if (!response.ok) {
      setMessage(body.error || "CompanyCam pull did not run.");
      return;
    }
    setMessage(`CompanyCam matched ${body.matchedProjects} projects and saved ${body.photosSaved} photos.`);
  }

  async function removeDemo() {
    if (!window.confirm("Remove the example stories? Real Housecall Pro jobs stay.")) return;
    const response = await fetch("/api/admin/settings", { method: "DELETE" });
    const body = await response.json();
    setMessage(response.ok ? `Removed ${body.removed} example stories.` : "Could not remove the example stories.");
  }

  async function copySnippet() {
    await navigator.clipboard.writeText(snippet);
    setMessage("Embed snippet copied.");
  }

  return (
    <div className="editor-grid">
      <form className="panel" style={{ background: "white", border: "1px solid var(--line)", borderRadius: 18 }} onSubmit={save}>
        <h2>Privacy & publishing</h2>
        <div className="split">
          <label>
            Pin offset (feet)
            <input
              type="number"
              min={200}
              max={2500}
              value={settings.privacyOffsetFeet}
              onChange={(event) => setSettings({ ...settings, privacyOffsetFeet: Number(event.target.value) })}
            />
          </label>
          <label>
            Max map zoom
            <input
              type="number"
              min={8}
              max={15}
              value={settings.maxZoom}
              onChange={(event) => setSettings({ ...settings, maxZoom: Number(event.target.value) })}
            />
          </label>
        </div>
        <p className="help">
          Public pins move at least 200 feet and maps cannot zoom past 15. The default is about 500 feet. The bearing is
          derived from the job and stays put until you change the offset or the pin salt.
        </p>
        <label>
          <input
            type="checkbox"
            checked={settings.autoPublish}
            onChange={(event) => setSettings({ ...settings, autoPublish: event.target.checked })}
          />{" "}
          Auto-publish completed Housecall Pro jobs
        </label>
        <p className="help">Leave this off to review each job as a draft. Canceled and deleted jobs are hidden either way.</p>
        <label>
          Business phone
          <input
            value={settings.phone}
            onChange={(event) => setSettings({ ...settings, phone: event.target.value })}
          />
        </label>
        <p className="help">
          One number for the header, footer, job pages, town pages, and widgets. Call uses tel: and Text uses sms: with a short note that names the town.
        </p>
        <p className="help">
          Shop address: {props.businessAddress.street}, {props.businessAddress.locality}, {props.businessAddress.region}{" "}
          {props.businessAddress.postalCode}. This is the footer and JSON-LD address. It is not a customer job site, and it does not change GOOGLE_PLACE_ID.
        </p>
        <label>
          Estimate link
          <input value={settings.ctaUrl} onChange={(event) => setSettings({ ...settings, ctaUrl: event.target.value })} />
        </label>
        <label>
          Button label
          <input value={settings.ctaLabel} onChange={(event) => setSettings({ ...settings, ctaLabel: event.target.value })} />
        </label>
        <div className="actions">
          <button className="primary" type="submit">
            Save settings
          </button>
        </div>
        {message ? <p>{message}</p> : null}
      </form>
      <div>
        <div className="side-card">
          <h2>Housecall Pro sync</h2>
          <p className="help">
            {props.counts.draft} drafts · {props.counts.published} published · {props.counts.hidden} hidden
          </p>
          <p className="help">{props.hcpConfigured ? "API key is set." : "HOUSECALL_PRO_API_KEY is not set. Sample stories still work."}</p>
          {sync ? (
            <p>
              Last {sync.trigger} sync: {sync.status}
              {sync.finishedAt ? ` · ${new Date(sync.finishedAt).toLocaleString()}` : ""}
              <br />
              {sync.jobsSeen} seen, {sync.jobsUpserted} upserted, {sync.photosSaved} photos.
              {sync.error ? <span className="error"> {sync.error}</span> : null}
            </p>
          ) : (
            <p className="help">No sync has run yet.</p>
          )}
          <button className="primary" type="button" disabled={!props.hcpConfigured || running} onClick={syncNow}>
            {running ? "Syncing…" : "Sync now"}
          </button>
          <button className="ghost" type="button" onClick={reresolveServices}>
            Re-resolve services & titles
          </button>
          <p className="help">
            A representative import of the newest completed jobs that have photos, saved as drafts:{" "}
            <code>npm run sync -- --sample 50</code>
          </p>
          <button className="danger" type="button" onClick={removeDemo}>
            Remove example stories
          </button>
          <p className="help">
            Example stories are marked in the queue. They use the sample photos in public/seed-photos and are meant to come out once Housecall Pro and CompanyCam photos are in.
          </p>
        </div>
        <div className="side-card">
          <h2>Webhook</h2>
          <p className="snippet">{props.webhookUrl}</p>
          <ol className="help">
            <li>In Housecall Pro, open My Apps → Webhooks. This requires the MAX plan.</li>
            <li>Turn webhooks on, paste the URL above, and save.</li>
            <li>Copy the signing secret into HOUSECALL_PRO_WEBHOOK_SECRET and restart the app.</li>
            <li>Enable job.completed, job.updated, job.canceled, and job.deleted.</li>
          </ol>
          <p className="help">
            {props.webhookConfigured ? "A webhook secret is configured." : "No webhook secret yet. Requests will be rejected."}{" "}
            Each event is checked with HMAC-SHA256 of <code>Api-Timestamp.rawBody</code>.
          </p>
          <p className="help">
            Maps: {props.googleMapsConfigured ? "Google Maps key is set, so widgets use Google." : "Widgets use Leaflet and OpenStreetMap."}
          </p>
        </div>
        <div className="side-card">
          <h2>xAI vision</h2>
          <p className="help">
            ${props.visionSpendUsd.toFixed(2)} of ${props.visionCapUsd.toFixed(2)} spent since the map deploy. The cap covers pin previews, story photos, and admin vision. At the cap, sync keeps going and skips images.
          </p>
        </div>
        <div className="side-card">
          <h2>Google reviews</h2>
          <p className="help">
            Google Business Profile is the full review list. Google must approve Business Profile API access for the Cloud project before Connect works. Until then, set GOOGLE_PLACES_API_KEY and GOOGLE_PLACE_ID for the five most relevant Places reviews.
          </p>
          <p className="help">
            {props.googleConnected ? "Google Business Profile is connected." : "Not connected."}{" "}
            {props.placesConfigured ? "Places API fallback is configured." : "Places API fallback is not configured."}
          </p>
          {props.googleOauthConfigured ? (
            <a className="button" href="/api/admin/google/start">
              Connect Google Business Profile
            </a>
          ) : (
            <p className="help">Set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET to enable the connect button.</p>
          )}
          <button className="ghost" type="button" onClick={syncGoogle}>
            Sync Google reviews
          </button>
          <p>
            <a href="/admin/reviews">Confirm suggested matches</a>
          </p>
        </div>
        <div className="side-card">
          <h2>CompanyCam photos</h2>
          <p className="help">
            Housecall Pro is the photo source on the hourly sync. CompanyCam stays off unless you enable it. A manual pull still stores photos as suggestions until someone confirms them.
          </p>
          <label>
            <input
              type="checkbox"
              checked={settings.companyCamEnabled}
              onChange={(event) => setSettings({ ...settings, companyCamEnabled: event.target.checked })}
            />{" "}
            Include CompanyCam on the hourly sync
          </label>
          <p className="help">
            {props.companyCamConfigured
              ? "COMPANYCAM_API_TOKEN is set."
              : "Set COMPANYCAM_API_TOKEN before a pull can run. Nothing is sent to CompanyCam."}
          </p>
          <button className="ghost" type="button" disabled={!props.companyCamConfigured} onClick={pullCompanyCam}>
            Pull CompanyCam photos
          </button>
        </div>
        <div className="side-card">
          <h2>Webflow embed</h2>
          <label>
            Widget
            <select value={widget} onChange={(event) => setWidget(event.target.value)}>
              <option value="ds-job-map">Map</option>
              <option value="ds-neighborhood-widget">Jobs near you</option>
              <option value="ds-job-carousel">Carousel</option>
              <option value="ds-seo-jobs">SEO list</option>
              <option value="ds-town-feed">Town feed</option>
              <option value="ds-featured-projects">Featured projects</option>
            </select>
          </label>
          <div className="split">
            <label>
              Town
              <select value={town} onChange={(event) => setTown(event.target.value)}>
                <option value="">All towns</option>
                {props.towns.map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Service
              <select value={service} onChange={(event) => setService(event.target.value)}>
                <option value="">All services</option>
                {props.services.map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Limit
            <input
              inputMode="numeric"
              placeholder="Widget default"
              value={limit}
              onChange={(event) => setLimit(event.target.value.replace(/[^\d]/g, "").slice(0, 2))}
            />
          </label>
          <pre className="snippet">{snippet}</pre>
          <button className="ghost" type="button" onClick={copySnippet}>
            Copy snippet
          </button>
          <p className="help">
            Paste into a Webflow Embed. If the page has several widgets, include the script tag only once. Preview them
            on the <a href="/demo/widgets">widget demo</a>.
          </p>
        </div>
      </div>
    </div>
  );
}
