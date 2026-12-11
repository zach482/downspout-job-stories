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
| `APP_URL` | Public origin, such as `https://jobs.downspoutservices.com`. Used for canonical URLs, the sitemap, and embed snippets. |
| `ADMIN_PASSWORD` | Staff password. Defaults to `downspout` when unset. |
| `SESSION_SECRET` | Signs the admin cookie. |
| `PIN_SALT` | Secret used to place map pins. Set it once. Changing it moves every pin. |
| `HOUSECALL_PRO_API_KEY` | Housecall Pro API key. Sent as `Authorization: Token <key>`. |
| `HOUSECALL_PRO_WEBHOOK_SECRET` | Signing secret shown after you save the webhook URL. |
| `GOOGLE_MAPS_API_KEY` | Optional. When set, embeds use Google Maps. Otherwise they use Leaflet and OpenStreetMap. |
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

The sync walks `https://api.housecallpro.com/jobs?work_status[]=completed&expand[]=attachments`. Job type, tags, description, completed date, city, state, ZIP, and coordinates are stored. Street, customer name, email, and phone are not. A completed job lands as a **draft** unless auto-publish is turned on. Later edits in the admin are kept when Housecall Pro sends another update.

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
<div id="ds-seo-jobs"></div>
<script src="https://jobs.downspoutservices.com/widget/loader.js" async></script>
```

Include the script once per page. Optional attributes narrow a widget:

```html
<div id="ds-job-map" data-town="warwick" data-service="roof-wash"></div>
```

`data-town` is the town slug (`south-kingstown`, `east-greenwich`, `newport`). `data-service` is the service slug (`gutter-cleaning`, `window-cleaning`, `christmas-light-installation`). A locked attribute is not overridden by the chips inside that widget.

Widget styles live in a shadow root, so they do not inherit or overwrite the Webflow stylesheet. Preview all four on `/demo/widgets` before publishing the Webflow site.

OpenStreetMap tiles are the default and need no key. Set `GOOGLE_MAPS_API_KEY` (HTTP-referrer restricted) to switch embeds to Google Maps.

## Privacy

Public pages, the JSON used by widgets, and sitemap URLs expose:

- title, description, service labels
- neighborhood or town, state, and ZIP, formatted like `Conimicut, RI 02889`
- photos, reviews, and a shifted map pin

They do not expose street addresses, customer names, emails, phone numbers, or the coordinates stored from Housecall Pro.

Pins sit on a circle around the property. The radius is the offset in settings (200–2,500 feet, default 500). The direction comes from an HMAC of the address, using `PIN_SALT`, so it stays put and cannot be reversed from the public job id. Repeat visits to the same address share one pin. Staff can snap a job to the town center or hide it. Map zoom cannot go past 15, and the setting cannot raise that cap.

Descriptions copied from Housecall Pro are scrubbed for emails, phone numbers, and street-like lines before they are saved.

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
