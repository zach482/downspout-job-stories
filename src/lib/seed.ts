import crypto from "crypto";
import { readFile } from "fs/promises";
import path from "path";
import { getDb } from "./db";
import type { HcpJob } from "./hcp";
import { deleteDemoJobs } from "./jobs";
import { ingestHcpJob } from "./sync";

type SeedReview = {
  name: string;
  rating: number;
  text: string;
  response: string;
  source: "google" | "facebook";
};

type SeedJob = {
  id: string;
  street: string;
  town: string;
  state: string;
  zip: string;
  neighborhood: string;
  lat: number;
  lng: number;
  jobType: string;
  tags: string[];
  title: string;
  description: string;
  completedAt: string;
  status: "draft" | "published" | "hidden";
  showcase: boolean;
  review?: SeedReview;
};

type SeedRole = "before" | "after" | "general";
export type SeedCompare = "slider" | "pair" | "single";

const SEED_ASSET_VERSION = "2";

const PHOTO_SETS: Record<string, { file: string; role: SeedRole }[]> = {
  "house-wash": [
    { file: "house-wash-after.jpg", role: "after" },
    { file: "house-wash-before.jpg", role: "before" },
  ],
  "roof-wash": [
    { file: "roof-wash-after.jpg", role: "after" },
    { file: "roof-wash-before.jpg", role: "before" },
  ],
  "gutter-cleaning": [
    { file: "gutter-cleaning-after.jpg", role: "after" },
    { file: "gutter-cleaning-before.jpg", role: "before" },
  ],
  pavers: [
    { file: "pavers-after.jpg", role: "after" },
    { file: "pavers-before.jpg", role: "before" },
  ],
  windows: [
    { file: "windows-after.jpg", role: "after" },
    { file: "windows-before.jpg", role: "before" },
  ],
  commercial: [
    { file: "commercial-after.jpg", role: "after" },
    { file: "commercial-before.jpg", role: "before" },
  ],
  "christmas-lights": [{ file: "christmas-lights.jpg", role: "general" }],
  "gutter-guards": [{ file: "gutter-guards.jpg", role: "general" }],
};

export function seedVisualFor(job: { title: string; tags: string[]; jobType: string }): {
  key: string;
  compare: SeedCompare;
  files: { file: string; role: SeedRole }[];
} {
  const title = job.title.toLowerCase();
  const tags = job.tags.join(" ").toLowerCase();
  const type = job.jobType.toLowerCase();
  if (tags.includes("commercial") || title.includes("storefront")) {
    return { key: "commercial", compare: "slider", files: PHOTO_SETS.commercial };
  }
  if (title.includes("christmas") || tags.includes("christmas") || type.includes("christmas")) {
    return { key: "christmas-lights", compare: "single", files: PHOTO_SETS["christmas-lights"] };
  }
  if (title.includes("guard") || type.includes("guard")) {
    return { key: "gutter-guards", compare: "single", files: PHOTO_SETS["gutter-guards"] };
  }
  if (type.includes("gutter install") || title.includes("gutter installation")) {
    return { key: "gutter-guards", compare: "single", files: PHOTO_SETS["gutter-guards"] };
  }
  if (title.includes("gutter") || type.includes("gutter")) {
    return { key: "gutter-cleaning", compare: "slider", files: PHOTO_SETS["gutter-cleaning"] };
  }
  if (title.includes("paver") || tags.includes("patio") || type.includes("paver")) {
    return { key: "pavers", compare: "pair", files: PHOTO_SETS.pavers };
  }
  if (title.includes("window") || type.includes("window")) {
    return { key: "windows", compare: "slider", files: PHOTO_SETS.windows };
  }
  if (title.includes("roof") || tags.includes("roof")) {
    return { key: "roof-wash", compare: "slider", files: PHOTO_SETS["roof-wash"] };
  }
  return { key: "house-wash", compare: "slider", files: PHOTO_SETS["house-wash"] };
}

export function seedPhotoPlan() {
  return JOBS.map((job) => ({ id: job.id, title: job.title, ...seedVisualFor(job) }));
}

const JOBS: SeedJob[] = [
  {
    id: "seed_warwick_roof",
    street: "18 Bayberry Lane",
    town: "Warwick",
    state: "RI",
    zip: "02889",
    neighborhood: "Conimicut",
    lat: 41.7178,
    lng: -71.3864,
    jobType: "Washing",
    tags: ["Roof Wash", "Residential", "5 Star Review"],
    title: "Roof Wash in Warwick",
    description:
      "Soft-washed a two-story asphalt roof to lift black streaks and algae without high pressure. Gutters were rinsed on the same visit, and the landscaping was covered and rinsed before the crew left.",
    completedAt: "2026-09-18T15:10:00.000Z",
    status: "published",
    showcase: true,
    review: {
      name: "Megan T.",
      rating: 5,
      text: "The roof looks new again. They explained the soft wash, protected the plantings, and left the driveway cleaner than they found it.",
      response: "Thank you, Megan. Algae holds moisture against the shingles, so a gentle wash is the right way to take it off.",
      source: "google",
    },
  },
  {
    id: "seed_warwick_house",
    street: "44 Shore Road",
    town: "Warwick",
    state: "RI",
    zip: "02889",
    neighborhood: "Oakland Beach",
    lat: 41.7036,
    lng: -71.3889,
    jobType: "Washing",
    tags: ["House Wash", "Siding Wash", "Residential"],
    title: "House Wash in Warwick",
    description:
      "Low-pressure house wash on vinyl siding, trim, and the front entry. Salt film and green mildew came off the north wall, which sits in the shade most of the day.",
    completedAt: "2026-08-02T17:40:00.000Z",
    status: "published",
    showcase: false,
  },
  {
    id: "seed_warwick_gutter",
    street: "9 Buttonwoods Drive",
    town: "Warwick",
    state: "RI",
    zip: "02886",
    neighborhood: "Buttonwoods",
    lat: 41.6922,
    lng: -71.4095,
    jobType: "Gutter Clean",
    tags: ["Gutter Cleaning", "Residential"],
    title: "Gutter Cleaning in Warwick",
    description:
      "Cleared maple keys and shingle grit from the gutters and downspouts, then flushed each run until the water dropped freely at the outlets. A loose miter was reseated and sealed.",
    completedAt: "2026-11-06T16:05:00.000Z",
    status: "published",
    showcase: false,
  },
  {
    id: "seed_warwick_windows",
    street: "9 Buttonwoods Drive",
    town: "Warwick",
    state: "RI",
    zip: "02886",
    neighborhood: "Buttonwoods",
    lat: 41.6922,
    lng: -71.4095,
    jobType: "Window Cleaning",
    tags: ["Residential"],
    title: "Window Cleaning in Warwick",
    description:
      "Inside and out on the first and second floors, including the tracks and sills. Hard-water spots on the waterside glass were treated before the final wipe.",
    completedAt: "2026-11-06T18:20:00.000Z",
    status: "published",
    showcase: false,
    review: {
      name: "Andre P.",
      rating: 5,
      text: "We booked gutters and windows together. Both crews were on time, and the bay windows finally look clear from the inside.",
      response: "Glad we could knock both out in one afternoon, Andre.",
      source: "google",
    },
  },
  {
    id: "seed_cranston_paver",
    street: "27 Broad Street",
    town: "Cranston",
    state: "RI",
    zip: "02905",
    neighborhood: "Edgewood",
    lat: 41.7692,
    lng: -71.3958,
    jobType: "Paver Clean Sand and Seal",
    tags: ["Patio Cleaning", "Residential", "5 Star Review"],
    title: "Paver Sealing in Cranston",
    description:
      "Washed the patio, re-sanded the joints, and sealed the field so the color stays even and weeds have a harder time in the joints. Furniture went back the next day once the sealer cured.",
    completedAt: "2026-06-21T19:00:00.000Z",
    status: "published",
    showcase: true,
    review: {
      name: "Lina C.",
      rating: 5,
      text: "The patio had gone gray and the joints were empty. It looks finished again, and they were careful around the garden beds.",
      response: "Those joints needed sand before the sealer, or the next rain would have washed it right back out. Enjoy the patio.",
      source: "facebook",
    },
  },
  {
    id: "seed_cranston_guards",
    street: "110 Garden Street",
    town: "Cranston",
    state: "RI",
    zip: "02920",
    neighborhood: "Oak Lawn",
    lat: 41.7844,
    lng: -71.4588,
    jobType: "Gutter Guard Install",
    tags: ["Gutter Cleaning", "Residential"],
    title: "Gutter Guard Installation in Cranston",
    description:
      "Installed guards on the front and rear runs after a full cleaning. The pine needles that used to mat in the gutter now stay on top, where a broom or a rainstorm can move them.",
    completedAt: "2026-05-14T14:30:00.000Z",
    status: "published",
    showcase: false,
  },
  {
    id: "seed_providence_east",
    street: "6 Hope Street",
    town: "Providence",
    state: "RI",
    zip: "02906",
    neighborhood: "East Side",
    lat: 41.8308,
    lng: -71.3948,
    jobType: "Washing",
    tags: ["House Wash", "Residential"],
    title: "House Wash in Providence",
    description:
      "House wash on painted wood and a brick foundation. The mix was kept gentle on the older paint, and the crew worked top to bottom so the rinse did not streak the siding.",
    completedAt: "2026-07-09T15:45:00.000Z",
    status: "published",
    showcase: false,
  },
  {
    id: "seed_providence_hill",
    street: "88 Atwells Avenue",
    town: "Providence",
    state: "RI",
    zip: "02903",
    neighborhood: "Federal Hill",
    lat: 41.8221,
    lng: -71.4238,
    jobType: "Washing",
    tags: ["House Wash", "Commercial"],
    title: "Storefront Wash in Providence",
    description:
      "Washed the storefront, awning frame, and the sidewalk apron before the weekend rush. Gum and winter salt came off the entry without etching the glass.",
    completedAt: "2026-04-11T13:15:00.000Z",
    status: "published",
    showcase: true,
    review: {
      name: "Chris D.",
      rating: 5,
      text: "They came before we opened and had the front of the shop done before the lunch crowd. It made a visible difference from the street.",
      response: "Happy to work around opening hours. Thanks for trusting us with the storefront.",
      source: "google",
    },
  },
  {
    id: "seed_sk_lights",
    street: "15 High Street",
    town: "South Kingstown",
    state: "RI",
    zip: "02879",
    neighborhood: "Wakefield",
    lat: 41.4374,
    lng: -71.5004,
    jobType: "Christmas Light Install",
    tags: ["Christmas Lights", "Residential", "5 Star Review"],
    title: "Christmas Light Installation in South Kingstown",
    description:
      "Custom-cut commercial grade lights on the roofline, the two front peaks, and the walkway trees. The install is on a timer, and takedown is already on the January schedule.",
    completedAt: "2026-11-20T21:10:00.000Z",
    status: "published",
    showcase: true,
    review: {
      name: "Priya S.",
      rating: 5,
      text: "No ladder for us this year. The lines are straight, the color is warm, and they already booked the takedown.",
      response: "Those peaks are steeper than they look from the street. Glad the lights landed the way you wanted.",
      source: "google",
    },
  },
  {
    id: "seed_sk_gutter",
    street: "4 Columbia Street",
    town: "South Kingstown",
    state: "RI",
    zip: "02879",
    neighborhood: "Peace Dale",
    lat: 41.4448,
    lng: -71.4976,
    jobType: "Gutter Clean",
    tags: ["Gutter Cleaning", "Residential"],
    title: "Gutter Cleaning in South Kingstown",
    description:
      "Fall clean-out after the oaks dropped. Both downspouts at the driveway were packed solid and are flowing again. We flagged a pitch issue on the rear run for a later repair.",
    completedAt: "2026-11-02T16:40:00.000Z",
    status: "published",
    showcase: false,
  },
  {
    id: "seed_narr_roof",
    street: "210 Ocean Road",
    town: "Narragansett",
    state: "RI",
    zip: "02882",
    neighborhood: "Narragansett",
    lat: 41.4328,
    lng: -71.4562,
    jobType: "Washing",
    tags: ["Roof Wash", "Residential"],
    title: "Roof Wash in Narragansett",
    description:
      "Soft wash on a coastal roof with heavy lichen on the north slope. The treatment stays on the shingles long enough to lift the growth, then the rain finishes the rinse.",
    completedAt: "2026-09-03T14:55:00.000Z",
    status: "published",
    showcase: false,
    review: {
      name: "Helen M.",
      rating: 5,
      text: "The north side of the roof was green. A week later it was a normal gray again. Very straightforward crew.",
      response: "Coastal roofs pick up lichen fast. A soft wash is easier on the granules than a pressure tip.",
      source: "facebook",
    },
  },
  {
    id: "seed_narr_paver",
    street: "12 Galilee Road",
    town: "Narragansett",
    state: "RI",
    zip: "02882",
    neighborhood: "Galilee",
    lat: 41.3768,
    lng: -71.5092,
    jobType: "Paver Clean and Sand",
    tags: ["Patio Cleaning", "Residential"],
    title: "Paver Cleaning in Narragansett",
    description:
      "Cleaned a salt-stained walk and refilled the joints with sand. We skipped sealer on this visit so the owner can decide after a season of weather.",
    completedAt: "2026-05-28T18:05:00.000Z",
    status: "published",
    showcase: false,
  },
  {
    id: "seed_eg_windows",
    street: "33 Main Street",
    town: "East Greenwich",
    state: "RI",
    zip: "02818",
    neighborhood: "Hill and Harbour",
    lat: 41.6662,
    lng: -71.4488,
    jobType: "Window Cleaning",
    tags: ["Residential", "5 Star Review"],
    title: "Window Cleaning in East Greenwich",
    description:
      "Full interior and exterior clean, including the divided-light windows on the front elevation. Screens were washed and reset, and the sills were wiped.",
    completedAt: "2026-10-01T15:25:00.000Z",
    status: "published",
    showcase: true,
    review: {
      name: "Jonah R.",
      rating: 5,
      text: "Divided lights are a pain and they still came out streak-free. We will book them again in the spring.",
      response: "Those muntins take time. Thanks for the kind words, Jonah.",
      source: "google",
    },
  },
  {
    id: "seed_eg_install",
    street: "8 Cedar Avenue",
    town: "East Greenwich",
    state: "RI",
    zip: "02818",
    neighborhood: "East Greenwich",
    lat: 41.6538,
    lng: -71.4704,
    jobType: "Gutter Install",
    tags: ["Residential"],
    title: "Gutter Installation in East Greenwich",
    description:
      "Replaced a failing rear gutter and two downspouts, and tied the discharge into the existing splash blocks so water lands away from the foundation.",
    completedAt: "2026-03-19T17:10:00.000Z",
    status: "published",
    showcase: false,
  },
  {
    id: "seed_newport_house",
    street: "5 Washington Street",
    town: "Newport",
    state: "RI",
    zip: "02840",
    neighborhood: "The Point",
    lat: 41.4918,
    lng: -71.3168,
    jobType: "Washing",
    tags: ["House Wash", "Residential", "5 Star Review"],
    title: "House Wash in Newport",
    description:
      "Gentle wash on a historic wood house near the harbor. Paint was tested first, pressure stayed low, and the salt crust on the lower clapboards came off without raising the grain.",
    completedAt: "2026-08-22T16:50:00.000Z",
    status: "published",
    showcase: true,
    review: {
      name: "Claire B.",
      rating: 5,
      text: "We were nervous about the old paint. They tested a small spot, then washed the whole house. It looks cared for, not stripped.",
      response: "Old paint and high pressure do not belong together. Thank you for letting us take the slower approach.",
      source: "google",
    },
  },
  {
    id: "seed_newport_takedown",
    street: "19 Bellevue Avenue",
    town: "Newport",
    state: "RI",
    zip: "02840",
    neighborhood: "Bellevue",
    lat: 41.4862,
    lng: -71.3086,
    jobType: "Christmas Light Takedown",
    tags: ["Christmas Lights", "Residential"],
    title: "Christmas Light Takedown in Newport",
    description:
      "Removed the holiday lighting, coiled and labeled each run, and stored the clips for next season. A few burned bulbs were set aside for the spring inventory.",
    completedAt: "2026-01-08T15:00:00.000Z",
    status: "draft",
    showcase: false,
  },
  {
    id: "seed_cranston_siding",
    street: "51 Phenix Avenue",
    town: "Cranston",
    state: "RI",
    zip: "02920",
    neighborhood: "Oak Lawn",
    lat: 41.7861,
    lng: -71.4495,
    jobType: "Washing",
    tags: ["Siding Wash", "Residential"],
    title: "Siding Wash in Cranston",
    description:
      "Washed shaded vinyl that had gone green along the back of the house. The sunny elevations only needed a maintenance rinse.",
    completedAt: "2026-10-16T18:35:00.000Z",
    status: "draft",
    showcase: false,
  },
  {
    id: "seed_providence_windows",
    street: "120 Benefit Street",
    town: "Providence",
    state: "RI",
    zip: "02906",
    neighborhood: "College Hill",
    lat: 41.8264,
    lng: -71.4032,
    jobType: "Window Cleaning",
    tags: ["Residential"],
    title: "Window Cleaning in Providence",
    description:
      "Exterior clean on a three-story house, plus the interior of the parlor floor. Storm windows were labeled as they came out so they went back in the same openings.",
    completedAt: "2026-09-29T14:20:00.000Z",
    status: "draft",
    showcase: false,
  },
  {
    id: "seed_warwick_paver_draft",
    street: "70 Post Road",
    town: "Warwick",
    state: "RI",
    zip: "02886",
    neighborhood: "Apponaug",
    lat: 41.7086,
    lng: -71.4258,
    jobType: "Paver Clean and Sand",
    tags: ["Patio Cleaning", "Residential"],
    title: "Paver Cleaning in Warwick",
    description:
      "Cleaned a front walk and the steps, then brushed polymeric sand into the joints. Sealing can wait until the owner picks a sheen.",
    completedAt: "2026-10-22T17:55:00.000Z",
    status: "draft",
    showcase: false,
  },
  {
    id: "seed_wg_roof",
    street: "3 Victory Highway",
    town: "West Greenwich",
    state: "RI",
    zip: "02817",
    neighborhood: "West Greenwich",
    lat: 41.6362,
    lng: -71.641,
    jobType: "Washing",
    tags: ["Roof Wash", "Residential"],
    title: "Roof Wash in West Greenwich",
    description:
      "Soft-washed a ranch roof set back from the road. The owner asked us to hold this story off the public site until they review the photos.",
    completedAt: "2026-09-12T15:35:00.000Z",
    status: "hidden",
    showcase: false,
  },
];

function shouldAutoSeed(): boolean {
  if (process.env.DISABLE_AUTO_SEED === "1") return false;
  const flag = process.env.SEED_DEMO_DATA;
  if (flag === "false" || flag === "0") return false;
  if (flag === "true" || flag === "1") return true;
  return process.env.NODE_ENV !== "production";
}

export async function seedDemo(): Promise<number> {
  const db = getDb();
  const existing = db.prepare(`SELECT COUNT(*) AS c FROM jobs WHERE source = 'seed'`).get() as { c: number };
  if (existing.c > 0) return 0;

  for (const job of JOBS) {
    const visual = seedVisualFor(job);
    const hcp: HcpJob = {
      id: job.id,
      description: job.description,
      work_status: "completed",
      work_timestamps: { completed_at: job.completedAt },
      address: {
        street: job.street,
        city: job.town,
        state: job.state,
        zip: job.zip,
        latitude: job.lat,
        longitude: job.lng,
      },
      tags: job.tags,
      job_fields: { job_type: { name: job.jobType } },
      attachments: visual.files.map((asset, index) => ({
        id: `${job.id}_photo_${index}`,
        file_name: asset.role === "general" ? "project.jpg" : `${asset.role}.jpg`,
        url: `seed-file:${asset.file}`,
        file_type: "image/jpeg",
      })),
    };
    const result = await ingestHcpJob(hcp, {
      source: "seed",
      download: async (url) => {
        const file = path.basename(url.slice("seed-file:".length));
        const body = await readFile(path.join(process.cwd(), "public", "seed-photos", file));
        return { body, contentType: "image/jpeg" };
      },
    });
    const curated = job.status === "draft" ? 0 : 1;
    db.prepare(
      `UPDATE jobs SET title = ?, description = ?, neighborhood = ?, status = ?, is_showcase = ?, curated = ?, compare_mode = ? WHERE id = ?`,
    ).run(job.title, job.description, job.neighborhood, job.status, job.showcase ? 1 : 0, curated, visual.compare, result.id);

    if (job.review && result.id) {
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO reviews (id, job_id, reviewer_name, rating, text, owner_response, source, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        crypto.randomUUID(),
        result.id,
        job.review.name,
        job.review.rating,
        job.review.text,
        job.review.response,
        job.review.source,
        now,
        now,
      );
    }
  }
  return JOBS.length;
}

function seedAssetVersion(): string {
  const row = getDb().prepare(`SELECT value FROM settings WHERE key = 'seed_asset_version'`).get() as { value: string } | undefined;
  return row?.value || "";
}

function rememberSeedAssets(): void {
  getDb()
    .prepare(`INSERT INTO settings (key, value) VALUES ('seed_asset_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
    .run(SEED_ASSET_VERSION);
}

export async function seedIfEmpty(): Promise<void> {
  const db = getDb();
  if (!shouldAutoSeed()) return;
  const total = db.prepare(`SELECT COUNT(*) AS c FROM jobs`).get() as { c: number };
  const seeded = db.prepare(`SELECT COUNT(*) AS c FROM jobs WHERE source = 'seed'`).get() as { c: number };
  if (total.c === 0) {
    await seedDemo();
    rememberSeedAssets();
    return;
  }
  if (seeded.c > 0 && seedAssetVersion() !== SEED_ASSET_VERSION) {
    await clearAndSeed();
    rememberSeedAssets();
  }
}

export async function clearAndSeed(): Promise<number> {
  await deleteDemoJobs();
  return seedDemo();
}
