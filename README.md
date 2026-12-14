# Downspout Services job stories

Self-hosted portfolio, map, and moderation app for [Downspout Services](https://www.downspoutservices.com). Completed Housecall Pro jobs become public job stories. Visitors see a town, neighborhood, and ZIP. They never see a street, a customer name, or the exact GPS point from the work order.

The public site renders town and job pages for search engines. The same stories ship as Webflow embeds: a map, a “jobs near you” panel, a carousel, and a link list.

## What you get

- Housecall Pro backfill (`GET /jobs?work_status[]=completed&expand[]=attachments`) from the admin screen or `npm run sync`
- Webhook receiver for `job.completed`, `job.updated`, `job.canceled`, and `job.deleted`
- Photos copied into local disk or S3-compatible storage with EXIF and GPS removed
- Moderation queue: edit copy, choose before/after photos, attach a Google or Facebook review, publish or hide
- Privacy offset (default 500 ft, stable per property) and a map zoom cap of 15
- Server-rendered pages at `/jobs`, `/jobs/[town]`, and `/jobs/[town]/[job]`, plus `/sitemap.xml`
- Drop-in widgets at `/widget/loader.js` and a live preview at `/demo/widgets`

Sample stories for Warwick, Cranston, Providence, South Kingstown, Narragansett, East Greenwich, Newport, and West Greenwich load automatically in development. No API keys are required to click through the app.

## Run it locally

```bash
cp .env.example .env
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

| Place | URL |
| --- | --- |
| Public portfolio | http://localhost:3000 |
| Town page | http://localhost:3000/jobs/warwick |
| Widget demo | http://localhost:3000/demo/widgets |
| Staff sign-in | http://localhost:3000/admin/login |

The development admin password is `downspout` until you set `ADMIN_PASSWORD`.

```bash
npm test
npm run typecheck
npm run build
npm start
```

`npm start` is production mode and does not load sample stories unless `SEED_DEMO_DATA=true`.

## Environment

See `.env.example`.

| Variable | Purpose |
| --- | --- |
| `PUBLIC_BASE_URL` | Public origin, such as `https://downspout-job-stories.onrender.com`. Used for canonical URLs, the sitemap, cron, and embed snippets. `APP_URL` is still accepted if this is unset. |
| `ADMIN_PASSWORD` | Staff password. Defaults to `downspout` when unset. |
| `SESSION_SECRET` | Signs the admin cookie. |
| `PIN_SALT` | Secret used to place map pins. Set it once. Changing it moves every pin. |
| `HOUSECALL_PRO_API_KEY` | Housecall Pro API key. Sent as `Authorization: Token <key>`. |
| `HOUSECALL_PRO_WEBHOOK_SECRET` | Signing secret shown after you save the webhook URL. |
| `GOOGLE_MAPS_API_KEY` | Optional. When set, embeds use Google Maps. Otherwise they use Leaflet and OpenStreetMap. |
| `COMPANYCAM_API_TOKEN` | Optional CompanyCam bearer token. See below. |
| `CRON_SECRET` | Bearer token for `POST /api/cron/sync`. The cron also syncs Google reviews. |
| `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` | Business Profile OAuth. Requires Google’s API access approval. |
| `GOOGLE_PLACES_API_KEY`, `GOOGLE_PLACE_ID` | Places API (New) fallback, up to five reviews. The place id is not derived from the shop address. |
| `BUSINESS_STREET`, `BUSINESS_LOCALITY`, `BUSINESS_REGION`, `BUSINESS_POSTAL_CODE` | Shop address in the footer and JSON-LD. Defaults to 2300 Nooseneck Hill Rd, Coventry, RI 02816. |
| `XAI_API_KEY` | Grok summaries and before/after vision. Without it, summaries use a template and photo pairing uses capture time. |
| `XAI_VISION_MODEL` | Vision model for photo pairing. Default `grok-4.7`. |
| `DATA_DIR` | SQLite database and local photos. Default `./data`. |
| `SEED_DEMO_DATA` | `true` loads the Rhode Island sample on an empty database. `false` skips it. Development loads it when this is unset. |
| `S3_BUCKET`, `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Optional S3-compatible storage. Leave the bucket empty to keep files on disk. |

Housecall Pro attachment URLs expire after about an hour. The sync downloads each image, re-encodes it as a JPEG, drops EXIF/GPS, and stores that file. The signed URL is not kept.

## Housecall Pro

### Backfill

In **Settings → Sync now**, or on a schedule:

```bash
npm run sync
```

Example cron, hourly:

```cron
15 * * * * cd /opt/downspout-jobs && /usr/bin/npm run sync >> /var/log/downspout-sync.log 2>&1
```

The sync walks `https://api.housecallpro.com/jobs?work_status[]=completed&expand[]=attachments`. It only reads Housecall Pro. Job type, tags, description, completed date, city, state, ZIP, and coordinates are stored. Street, customer name, email, and phone are not. A completed job lands as a **draft** unless auto-publish is turned on. Later edits in the admin are kept when Housecall Pro sends another update.

To bring in a representative set instead of the full history, import the newest completed jobs that have photos and leave them as drafts:

```bash
npm run sync -- --sample 50
```

That stops after 50 photographed jobs (the cap is 60). A full `npm run sync` still walks every completed job.

### Webhooks

Housecall Pro → **My Apps → Webhooks** (MAX plan):

1. Turn webhooks on.
2. Set the URL to `https://jobs.downspoutservices.com/api/webhooks/housecallpro`.
3. Save, then copy the signing secret into `HOUSECALL_PRO_WEBHOOK_SECRET` and restart the app.
4. Enable `job.completed`, `job.updated`, `job.canceled`, and `job.deleted`.

Each request includes `Api-Timestamp` and `Api-Signature`. The signature is HMAC-SHA256 of:

```text
Api-Timestamp + "." + raw request body
```

keyed with the signing secret. The hex digest is compared in constant time. Events older than 10 minutes are rejected. `job.completed` and `job.updated` re-fetch the job with `expand[]=attachments`. `job.canceled` and `job.deleted` hide the story.

The same instructions are on the admin settings screen.

## Webflow

Add an **Embed** element and paste a snippet from **Admin → Settings**, or use:

```html
<div id="ds-job-map"></div>
<div id="ds-neighborhood-widget"></div>
<div id="ds-job-carousel"></div>
<div id="ds-town-feed" data-town="warwick"></div>
<div id="ds-seo-jobs"></div>
<script src="https://jobs.downspoutservices.com/widget/loader.js" async></script>
```

Include the script once per page. Optional attributes narrow a widget:

```html
<div id="ds-job-map" data-town="warwick" data-service="roof-wash"></div>
<div id="ds-featured-projects" data-service="house-wash" data-limit="6"></div>
<div id="ds-town-feed" data-town="warwick" data-service="gutter-cleaning" data-limit="4"></div>
```

`data-town` is the town slug (`south-kingstown`, `east-greenwich`, `newport`). `data-service` is a stable project slug (`house-wash`, `roof-wash`, `gutter-cleaning`, `gutter-guards`, `window-cleaning`, `paver-sealing`, `commercial`, `christmas-lights`, and the rest of `GET /api/public/services`) or an older chip slug (`washing`, `gutter-clean`, `gutter-install`, `gutter-guard`, `christmas-light-install`, `christmas-light-takedown`, `paver-clean`, `paver-seal`). A locked attribute is not overridden by the chips inside that widget.

`data-limit` caps how many stories the featured, carousel, SEO list, and town feed widgets request (1–48). Featured defaults to 12. The map already accepts `data-service` and `data-town`; it still draws every matching pin.

`#ds-featured-projects` reads `GET /api/public/featured`. It lists published stories a staff member has saved. Example stories stay out unless the embed sets `data-examples="1"` (the widget demo does this). A returned example is marked in the card. Review lines use initials, not the reviewer’s name.

The map drawer includes a before/after slider when both photos exist, service icons, review stars, and a **Get a Free Estimate** button. `#ds-town-feed` is a check-in style list of recent jobs in one town.

Widget styles live in a shadow root, so they do not inherit or overwrite the Webflow stylesheet. Preview them on `/demo/widgets` before publishing the Webflow site.

OpenStreetMap tiles are the default and need no key. Set `GOOGLE_MAPS_API_KEY` (HTTP-referrer restricted) to switch embeds to Google Maps.

## Google reviews

Two sources. Neither invents review text.

**Business Profile (full list).** In Google Cloud, request access to the Business Profile APIs for the project before the reviews endpoint will answer. Then create an OAuth client with redirect `{APP_URL}/api/admin/google/callback`, set `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET`, and use **Connect Google Business Profile** while signed in as zach@downspoutservices.com. The refresh token stays in the database. The hourly cron refreshes it and imports every review. Author names from this source are stored as a first name and last initial.

**Places API (New), available immediately.** Set `GOOGLE_PLACES_API_KEY` and `GOOGLE_PLACE_ID`. Sync imports at most five reviews. The text and author name are stored exactly as Google sends them. Public pages link the author and the review, and show the word Google. Do not edit that text.

Matching compares the reviewer’s initials with initials kept from Housecall Pro, and the review date with the job’s completed date (within 21 days). The full customer name is not stored, only initials and an HMAC. Suggestions wait in **Admin → Reviews** until someone confirms them. Unconfirmed reviews stay off job pages. Confirmed Google reviews are the only ones used in `Review` and `AggregateRating` JSON-LD.

## Project summaries

**Generate summary** on a job writes 2–4 sentences from the town, service, and notes. If `XAI_API_KEY` is set it uses the xAI Grok API (`XAI_MODEL`, default `grok-3`). Otherwise it uses a template. The result is a draft. **Approve summary** is what makes it the public description. Featured jobs (`#ds-featured-projects`) pair that story with its review and stars.

## Before and after vision

When `XAI_API_KEY` is set, every new job's photos are sent to Grok after the sync stores them. The default model is `grok-4.7` (`XAI_VISION_MODEL`). Photos are downscaled to about 1024px and sent together, one request per job, as JPEG data URLs with `detail: "low"` on `POST https://api.x.ai/v1/chat/completions`. The model labels each photo before, after, during, or other, flags house numbers, license plates, and faces, and picks one same-angle pair plus a hero.

The app then writes two composites onto the photo disk and serves them at `/api/media`: a 1600×800 side-by-side JPEG and a 1080×1080 stacked square. House numbers and plates are blurred in those composites when the model returns a box; otherwise that photo is left out of the pair. Faces are left out. The original before and after still drive the interactive slider once staff confirm them.

Nothing is published by the model. The queue shows the pair, the confidence, and the composites. **Approve pair** confirms that pair and publishes the story. **Approve all high-confidence** does the same for drafts at 80% or above, and only when someone clicks it. Swapping Before or After rebuilds the composites.

Without `XAI_API_KEY`, the capture-time suggestion is used and the composites are still generated.

Drafts that were synced before this step can be paired later. **Pair next drafts** on the queue, `npm run vision`, or `POST /api/cron/vision` with `Authorization: Bearer $CRON_SECRET` each take a rate-limited batch and resume on the next call. A 7-photo job is about $0.007 at grok-4.7 rates (256 low-detail image tokens at $2 / 1M, plus a short reply at $6 / 1M). The run logs the estimate.

Published featured items include `beforeAfterImage` and `socialImage` when those composites exist.

## SEO on the new site

Town and job pages are server-rendered with their own titles, descriptions, canonical URLs, Open Graph tags, breadcrumbs, and JSON-LD (`HomeAndConstructionBusiness`, `Service`, and review markup only when a real Google review is confirmed). The business JSON-LD postal address is the Coventry shop at 2300 Nooseneck Hill Rd, Coventry, RI 02816. `/sitemap.xml` lists those URLs and their photos.

Widgets are JavaScript. Search engines will not see the shadow DOM. The new site should link to the server-rendered job pages, ideally under the marketing domain (`https://www.downspoutservices.com/jobs/warwick`) by reverse-proxying this app. A subdirectory on the main domain is the stronger SEO setup. A subdomain still works, but it does not share as much authority.

Each widget mount on this app includes a `<noscript>` list of the same stories. The new site can also request `GET /api/public/fallback?town=warwick` or `?service=washing&featured=1` and place that HTML next to the embed.

## Embedding on the new Downspout site

The marketing site in [zach482/downspout-website](https://github.com/zach482/downspout-website) is a Vite and React single-page app using React Router. Routes are declared in `src/App.tsx`. A production build is static files from `vite build`. The repo does not name a host.

The job-story widgets are a separate app. Drop the loader into a React page with a container `div`. Styles stay inside a shadow root and use the same tokens as `src/index.css` (`--ds-teal`, `--ds-cyan`, `--ds-coast`, `--ds-paper`, and the rest). The typeface is Outfit Variable, which that site already loads, so a widget on the page uses the same font.

There is no per-town route yet. The service-area page is `/service-areas`. Service pages are `/services/:slug`, for example `/services/roof-washing` and `/services/gutter-cleaning`. The residential call to action is **Get a Free Quote**, which goes to `/quote`.

The hosted service is `https://downspout-job-stories.onrender.com`. Town section, for example inside the service-area page:

```html
<div id="ds-job-map" data-town="warwick"></div>
<div id="ds-town-feed" data-town="warwick" data-limit="8"></div>
<div id="ds-featured-projects" data-limit="6"></div>
<script src="https://downspout-job-stories.onrender.com/widget/loader.js" async></script>
```

Projects hub (`/projects` and `/projects/<service>`), for example `/projects/house-wash`:

```html
<div id="ds-featured-projects" data-service="house-wash" data-limit="12"></div>
<script src="https://downspout-job-stories.onrender.com/widget/loader.js" async></script>
```

The hub can also read JSON directly:

- `GET /api/public/featured?service=house-wash&town=warwick&limit=12`
- `GET /api/public/services`

Both accept an optional `examples=1`. Without it, sample stories are omitted. Every item includes `isExample`. Query parameters are optional. Responses allow `https://www.downspoutservices.com`, `https://downspoutservices.com`, and `https://downspout-website-preview.onrender.com`, and they send `cache-control: public, max-age=60`.

`GET /api/public/services` returns each stable slug, its label, and the count of published staff-confirmed stories. `GET /api/public/featured` returns `id`, `slug`, `title`, `serviceSlug`, `serviceLabel`, `town`, `state`, `completedDate` (month and year), `summary`, `heroPhoto`, `beforePhoto`, `afterPhoto` (absolute `url`, `width`, `height`, `alt`), `beforeAfterImage`, `socialImage` (the staff-approved composites, or `null`), `reviewQuote` (`{text, rating, authorInitials}` or `null`, and only for a review staff confirmed), `storyUrl`, `map` (the offset pin, or `null`), and `isExample`. Streets, customer names, emails, phones, and exact coordinates are not included.

Service page, for example `/services/roof-washing`:

```html
<div id="ds-job-carousel" data-service="roof-wash" data-limit="8"></div>
<script src="https://downspout-job-stories.onrender.com/widget/loader.js" async></script>
```

React component for `src/components/JobStories.tsx`. Render it on the route that should show the work. The loader watches the document, so a client-side route change still mounts the containers.

```tsx
import { useEffect } from "react";

const JOBS_ORIGIN = "https://downspout-job-stories.onrender.com";

export function JobStories({ town, service }: { town?: string; service?: string }) {
  useEffect(() => {
    if (document.querySelector("script[data-ds-widgets]")) return;
    const script = document.createElement("script");
    script.src = `${JOBS_ORIGIN}/widget/loader.js`;
    script.async = true;
    script.dataset.dsWidgets = "true";
    document.body.appendChild(script);
  }, []);

  return (
    <>
      <div id="ds-job-map" data-town={town} />
      <div id="ds-town-feed" data-town={town} />
      <div id="ds-featured-projects" data-service={service} data-limit={6} />
    </>
  );
}
```

Point the widget quote button at `https://www.downspoutservices.com/quote` from Admin → Settings.

## CompanyCam

CompanyCam is optional. With no token, sync never calls it.

1. In CompanyCam, create an access token.
2. Set `COMPANYCAM_API_TOKEN` and restart the app.
3. Run `npm run companycam`, or use **Pull CompanyCam photos** on the settings screen. The hourly Housecall Pro sync does not call CompanyCam unless **Include CompanyCam on the hourly sync** is turned on.

The app lists projects from `GET /v2/projects` and photos from `GET /v2/projects/{id}/photos` with `Authorization: Bearer <token>`. A project matches a job when the normalized street, city, and ZIP hash is the same and the photo was captured within 7 days of the job’s completed date. Repeat visits at one address stay separate. Photos marked `internal` are skipped. Every image goes through the same EXIF/GPS strip as Housecall Pro attachments. Street addresses and photographer names are not stored.

## Privacy

Public pages, the JSON used by widgets, and sitemap URLs expose:

- title, description, service labels
- neighborhood or town, state, and ZIP, formatted like `Conimicut, RI 02889`
- photos, reviews, and a shifted map pin

They do not expose street addresses, customer names, emails, phone numbers, or the coordinates stored from Housecall Pro.

Pins sit on a circle around the property. The radius is the offset in settings (200–2,500 feet, default 500). The direction comes from an HMAC of the address, using `PIN_SALT`, so it stays put and cannot be reversed from the public job id. Repeat visits to the same address share one pin. Staff can snap a job to the town center or hide it. Map zoom cannot go past 15, and the setting cannot raise that cap.

Descriptions copied from Housecall Pro are scrubbed for emails, phone numbers, and street-like lines before they are saved.

## Deploy on Render

`render.yaml` defines a Node web service and an hourly cron. The database and photos sit on a persistent disk at `/var/data` because the app uses SQLite, not Postgres. The cron service does not mount that disk. It calls `POST /api/cron/sync` on the web service with `CRON_SECRET`.

1. In Render, create a Blueprint from this repo.
2. Set `APP_URL` to the service URL (later `https://jobs.downspoutservices.com`).
3. Set `ADMIN_PASSWORD`, `HOUSECALL_PRO_API_KEY`, and `HOUSECALL_PRO_WEBHOOK_SECRET`.
4. Copy the generated `CRON_SECRET` onto the cron service as well, and set the cron service `APP_URL` to the same public origin.
5. Leave `SEED_DEMO_DATA` false. Add `COMPANYCAM_API_TOKEN` only when you want those photos.
6. Point the Housecall Pro webhook at `https://<your-host>/api/webhooks/housecallpro`.

`SESSION_SECRET` and `PIN_SALT` are generated once by the blueprint. Do not rotate `PIN_SALT` after launch.

## Deploy `jobs.downspoutservices.com`

The app is a long-running Node server. Webhook work and “Sync now” continue after the HTTP response, which fits a VM better than a frozen serverless function.

1. Point DNS for `jobs.downspoutservices.com` at the host.
2. Install Node.js 22.
3. Clone the repo, `npm ci`, `npm run build`.
4. Put production values in the environment. Set `APP_URL=https://jobs.downspoutservices.com`, a real `ADMIN_PASSWORD`, `SESSION_SECRET`, and `PIN_SALT`. Leave `SEED_DEMO_DATA` unset or `false`.
5. Mount a persistent disk at `DATA_DIR` (or configure S3).
6. Terminate TLS in nginx or Caddy and proxy to `127.0.0.1:3000`.
7. Run `npm start` under systemd, then add the cron entry and the Housecall Pro webhook.

Docker:

```bash
docker build -t downspout-jobs .
docker run -p 3000:3000 \
  -e APP_URL=https://jobs.downspoutservices.com \
  -e ADMIN_PASSWORD=... \
  -e SESSION_SECRET=... \
  -e PIN_SALT=... \
  -e HOUSECALL_PRO_API_KEY=... \
  -e HOUSECALL_PRO_WEBHOOK_SECRET=... \
  -v downspout-data:/data \
  downspout-jobs
```

Remove the sample stories from **Settings** (or `npm run seed -- --clear` on a database you are about to replace) before the first live sync if you loaded them.

## Project layout

- `src/app/(public)` — portfolio, town pages, job pages, widget demo
- `src/app/admin` — moderation queue and settings
- `src/app/api/webhooks/housecallpro` — signed webhooks
- `src/app/api/public` — widget JSON (CORS open, no private fields)
- `public/widget/loader.js` — the Webflow loader
- `src/lib/privacy.ts` — offset math
- `src/lib/exif.ts` — metadata stripping
- `src/scripts/sync.ts` — cron entry point

## Tests

```bash
npm test
```

The suite covers webhook HMAC verification, public payloads with no customer details or exact coordinates, stable pin offsets, and EXIF removal on ingested images.
