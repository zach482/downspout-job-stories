import fs from "fs";
import os from "os";
import path from "path";
import zlib from "zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, dbFile, getDb } from "../src/lib/db";
import type { HcpClient, HcpJob } from "../src/lib/hcp";
import { invoiceItemNames, lineItemNames } from "../src/lib/hcp";
import { centroidFromGeocode, isTakedownOnlyJob, jobPinDraft, jitterJob, listJobPins, listNearbyPins, publicPinId, recordJobPin, revalidateStoredPinLocations, syncJobPins } from "../src/lib/job-pins";
import linesFixture from "./fixtures/light-takedown-lines.json";
import { listMapPins } from "../src/lib/jobs";
import { backfillPinPreviews } from "../src/lib/pin-previews";
import { distanceFeet } from "../src/lib/privacy";
import { syncJobLimit } from "../src/lib/sync";
import { townByZip, townCenter, TOWN_CENTERS } from "../src/lib/towns";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-pins-"));
const STREET = "742 Evergreen Terrace";
const EMAIL = "secret.person@example.com";
const PHONE = "401-555-0148";
const NAME = "Zephyrine Quillhouse";
const HOUSE = { lat: 41.712345, lng: -71.456789 };

function job(partial: Partial<HcpJob> & { id: string }): HcpJob {
  return {
    description: "",
    work_status: "completed",
    work_timestamps: { completed_at: "2026-11-02T15:00:00.000Z" },
    updated_at: "2026-11-02T15:00:00.000Z",
    address: { city: "Warwick", state: "RI", zip: "02889", latitude: HOUSE.lat, longitude: HOUSE.lng },
    tags: [],
    ...partial,
  };
}

describe("2026 job pins", () => {
  beforeAll(() => {
    process.env.DATA_DIR = dir;
    process.env.DISABLE_AUTO_SEED = "1";
    process.env.PIN_SALT = "pin-test-salt";
    process.env.HCP_PAGE_DELAY_MS = "0";
    process.env.SYNC_MAX_JOBS = "1";
    process.env.XAI_API_KEY = "test-key";
    delete process.env.GOOGLE_PLACES_API_KEY;
    closeDb();
  });

  afterAll(() => {
    closeDb();
    delete process.env.HCP_PAGE_DELAY_MS;
    delete process.env.SYNC_MAX_JOBS;
    delete process.env.XAI_API_KEY;
  });

  it("keeps 2026 completed work and drops canceled, unscheduled, older, and equipment-only jobs", () => {
    expect(jobPinDraft(job({ id: "c1", work_status: "canceled", tags: ["Gutter Cleaning"] })).ok).toBe(false);
    expect(jobPinDraft(job({ id: "u1", work_status: "unscheduled", tags: ["Roof Wash"] })).ok).toBe(false);
    expect(jobPinDraft(job({ id: "old", work_timestamps: { completed_at: "2025-12-31T15:00:00.000Z" }, tags: ["Roof Wash"] })).ok).toBe(false);
    expect(
      jobPinDraft(
        job({
          id: "boom",
          job_fields: { job_type: { name: "Exterior service" } },
          description: "Boom lift and a trip charge.",
        }),
        ["Boom Lift", "Pipeline Automation", "lift rental"],
      ).ok,
    ).toBe(false);
    const scheduled = jobPinDraft(
      job({
        id: "sched",
        work_timestamps: { completed_at: null },
        schedule: { scheduled_end: "2026-06-15T16:00:00.000Z" },
        job_fields: { job_type: { name: "Window Cleaning" } },
      }),
    );
    expect(scheduled.ok).toBe(true);
    if (scheduled.ok) expect(scheduled.pin.service).toBe("window-cleaning");
    const lights = jobPinDraft(
      job({
        id: "lights",
        job_fields: { job_type: { name: "Exterior service" } },
        description: `Hung C9 lights along the roof. Call ${NAME}.`,
        address: { city: "Groton", state: "CT", zip: "06340", street: STREET, latitude: HOUSE.lat, longitude: HOUSE.lng },
      }),
    );
    expect(lights.ok).toBe(true);
    if (lights.ok) expect(lights.pin.service).toBe("christmas-light-installation");
  });

  it("jitters each job 0.15 to 0.3 miles from the house, deterministically", () => {
    const first = jitterJob("job-a", HOUSE.lat, HOUSE.lng);
    const second = jitterJob("job-a", HOUSE.lat, HOUSE.lng);
    const other = jitterJob("job-b", HOUSE.lat, HOUSE.lng);
    expect(second).toEqual(first);
    expect(other).not.toEqual(first);
    const feet = distanceFeet(HOUSE, first);
    expect(feet).toBeGreaterThan(0.15 * 5280 - 40);
    expect(feet).toBeLessThan(0.3 * 5280 + 40);
    expect(first.lat).not.toBe(HOUSE.lat);
    const center = townCenter("Warwick", "RI");
    expect(distanceFeet(first, center!)).toBeGreaterThan(500);
  });

  it("rejects a town-only geocode that is actually a street result when reading centroids", () => {
    expect(centroidFromGeocode({ results: [{ types: ["street_address"], geometry: { location: HOUSE } }] })).toBeNull();
  });

  it("publishes one opaque pin per 2026 job and leaves the address out of the payload", async () => {
    expect(syncJobLimit()).toBe(1);
    const fetches: string[] = [];
    const original = global.fetch;
    global.fetch = (async (url: RequestInfo | URL) => {
      fetches.push(String(url));
      throw new Error("unexpected fetch");
    }) as typeof fetch;
    let lineLookups = 0;
    const jobs = [
      job({ id: "pin_gutter_a", job_fields: { job_type: { name: "Gutter Clean" } }, updated_at: "2026-11-03T00:00:00.000Z" }),
      job({ id: "pin_gutter_b", job_fields: { job_type: { name: "Gutter Clean" } }, updated_at: "2026-10-01T00:00:00.000Z" }),
      job({
        id: "pin_lights",
        job_fields: { job_type: { name: "Christmas Light Install" } },
        description: `Call ${NAME} at ${PHONE} or ${EMAIL}. Meet at ${STREET}.`,
        address: { street: STREET, city: "Warwick", state: "RI", zip: "02889", latitude: HOUSE.lat, longitude: HOUSE.lng },
        customer: { first_name: "Zephyrine", last_name: "Quillhouse", email: EMAIL, mobile_number: PHONE },
        updated_at: "2026-09-01T00:00:00.000Z",
      }),
      job({ id: "pin_equipment", job_fields: { job_type: { name: "Pipeline Automation" } }, description: "Boom lift", updated_at: "2026-08-01T00:00:00.000Z" }),
      job({ id: "pin_canceled", work_status: "canceled", tags: ["Roof Wash"], updated_at: "2026-08-02T00:00:00.000Z" }),
      job({ id: "pin_2025", job_fields: { job_type: { name: "House Wash" } }, work_timestamps: { completed_at: "2025-05-01T12:00:00.000Z" }, updated_at: "2026-08-03T00:00:00.000Z" }),
    ];
    const client: HcpClient = {
      listCompletedJobs: async () => {
        throw new Error("story sync should not run for pins");
      },
      listPinJobs: async () => ({ jobs, page: 1, totalPages: 1 }),
      getJob: async (id) => jobs.find((item) => item.id === id) || jobs[0],
      getLineItems: async (id: string) => {
        lineLookups += 1;
        return id === "pin_lines" ? ["Roof Wash"] : [];
      },
      download: async () => null,
    };
    jobs.push(job({ id: "pin_lines", job_fields: { job_type: { name: "Exterior service" } }, description: "", updated_at: "2026-07-01T00:00:00.000Z" }));
    const result = await syncJobPins(client);
    global.fetch = original;
    expect(fetches.some((url) => url.includes("api.x.ai"))).toBe(false);
    expect(result.kept).toBe(4);
    expect(lineLookups).toBe(3);
    const pins = listJobPins({ base: "https://jobs.example" });
    expect(pins).toHaveLength(4);
    expect(new Set(pins.map((pin) => pin.id)).size).toBe(4);
    expect(pins.filter((pin) => pin.service === "gutter-cleaning")).toHaveLength(2);
    expect(pins.some((pin) => pin.service === "christmas-light-installation" && pin.month === "November 2026")).toBe(true);
    expect(pins.every((pin) => pin.beforeAfterUrl == null && pin.storyUrl == null)).toBe(true);
    const payload = JSON.stringify(pins);
    for (const secret of [STREET, EMAIL, PHONE, NAME, "pin_lights", "pin_gutter_a", "latitude", "customer"]) {
      expect(payload).not.toContain(secret);
    }
    expect(payload).not.toContain(String(HOUSE.lat));
    const nearby = listNearbyPins();
    expect(nearby).toHaveLength(pins.length);
    const jobPoints = new Set(pins.map((pin) => `${pin.lat},${pin.lng}`));
    for (const pin of nearby) {
      expect(Object.keys(pin).sort()).toEqual(["lat", "lng", "services", "year"]);
      expect(pin.year).toBe(2026);
      expect(pin.services.length).toBeGreaterThan(0);
      expect(pin.services.every((label) => typeof label === "string")).toBe(true);
      const feet = distanceFeet(HOUSE, pin);
      expect(feet).toBeGreaterThan(150 * 3.280839895 - 25);
      expect(feet).toBeLessThan(300 * 3.280839895 + 25);
      expect(jobPoints.has(`${pin.lat},${pin.lng}`)).toBe(false);
    }
    const nearbyJson = JSON.stringify(nearby);
    for (const secret of [STREET, EMAIL, PHONE, NAME, "pin_lights", "pin_gutter_a"]) {
      expect(nearbyJson).not.toContain(secret);
    }
    for (const key of ["id", "town", "street", "address", "email", "phone", "name", "customer", "zip", "hcp", "slug"]) {
      expect(nearbyJson).not.toContain(`"${key}"`);
    }
    getDb().pragma("wal_checkpoint(TRUNCATE)");
    const raw = fs.readFileSync(dbFile());
    for (const secret of [STREET, EMAIL, PHONE, NAME]) {
      expect(raw.includes(Buffer.from(secret)), secret).toBe(false);
    }
  });

  it("stops incremental paging once jobs are older than the cursor", async () => {
    const pages: number[] = [];
    const older = job({ id: "old_1", updated_at: "2020-01-01T00:00:00.000Z", work_timestamps: { completed_at: "2020-01-01T00:00:00.000Z" }, job_fields: { job_type: { name: "Window Cleaning" } } });
    const client: HcpClient = {
      listCompletedJobs: async () => ({ jobs: [], page: 1, totalPages: 1 }),
      listPinJobs: async (page) => {
        pages.push(page);
        if (page === 1) {
          return {
            jobs: [job({ id: "new_1", updated_at: "2026-12-01T00:00:00.000Z", job_fields: { job_type: { name: "House Wash" } } }), older],
            page: 1,
            totalPages: 4,
          };
        }
        return { jobs: [older], page, totalPages: 4 };
      },
      getJob: async () => older,
      download: async () => null,
    };
    const result = await syncJobPins(client);
    expect(result.full).toBe(false);
    expect(pages).toEqual([1]);
    expect(listJobPins({ service: "house-wash" })).toHaveLength(1);
  });

  it("keeps a per-job payload small when gzipped", async () => {
    for (const town of TOWN_CENTERS) {
      await recordJobPin(
        job({
          id: `bulk_${town.state}_${town.name}`,
          address: { city: town.name, state: town.state, zip: town.zips[0] || "02816", latitude: town.lat, longitude: town.lng },
          job_fields: { job_type: { name: "Gutter Clean" } },
        }),
      );
    }
    const body = listMapPins({ base: "https://jobs.example" });
    const json = JSON.stringify(body.jobPins);
    const nearbyJson = JSON.stringify(body.nearbyPins);
    const raw = Buffer.byteLength(json);
    const nearbyRaw = Buffer.byteLength(nearbyJson);
    const gzipped = zlib.gzipSync(json).length;
    const nearbyGzip = zlib.gzipSync(nearbyJson).length;
    console.log(
      `jobPins count=${body.jobPins.length} raw=${raw} gzip=${gzipped} nearby count=${body.nearbyPins.length} nearbyRaw=${nearbyRaw} nearbyGzip=${nearbyGzip}`,
    );
    expect(body.jobPins.length).toBeGreaterThan(40);
    expect(gzipped).toBeLessThan(raw);
    expect(json).not.toContain(STREET);
    expect(body.jobPins.every((pin) => pin.id === publicPinId(pin.id + "0000000000000000").slice(0, 16) || pin.id.length === 16)).toBe(true);
    expect(body.nearbyPins).toHaveLength(body.jobPins.length);
  });

  it("rescans every completed job once when the location cursor was never reset", async () => {
    expect(syncJobLimit()).toBe(1);
    getDb().prepare(`INSERT INTO settings (key, value) VALUES ('job_pin_cursor', '2099-01-01T00:00:00.000Z') ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run();
    getDb().prepare(`DELETE FROM settings WHERE key = 'job_pin_cursor_reset_v2'`).run();
    const pages: number[] = [];
    const older = (id: string, updated: string): HcpJob =>
      job({
        id,
        updated_at: updated,
        work_timestamps: { completed_at: "2026-03-01T15:00:00.000Z" },
        job_fields: { job_type: { name: "Window Cleaning" } },
      });
    const client: HcpClient = {
      listCompletedJobs: async () => {
        throw new Error("story listing is not the pin scan");
      },
      listPinJobs: async (page) => {
        pages.push(page);
        const item = older(`rescan_${page}`, `2026-02-0${page}T00:00:00.000Z`);
        return { jobs: [item], page, totalPages: 3 };
      },
      getJob: async () => older("unused", "2026-01-01T00:00:00.000Z"),
      download: async () => null,
    };
    const result = await syncJobPins(client);
    expect(result.full).toBe(true);
    expect(pages).toEqual([1, 2, 3]);
    expect(listJobPins({ service: "window-cleaning" }).length).toBeGreaterThanOrEqual(3);
    const flag = getDb().prepare(`SELECT value FROM settings WHERE key = 'job_pin_cursor_reset_v2'`).get() as { value: string };
    expect(flag.value).toBe("1");
  });

  it("jitters a geocoded house that sits in the job's town", async () => {
    process.env.GOOGLE_PLACES_API_KEY = "places-test-key";
    const house = { lat: 41.73, lng: -71.48 };
    const calls: { url: string; fieldMask?: string }[] = [];
    const fetcher = (async (url: RequestInfo | URL, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string> | undefined;
      calls.push({ url: String(url), fieldMask: headers?.["X-Goog-FieldMask"] });
      return new Response(JSON.stringify({ places: [{ location: { latitude: house.lat, longitude: house.lng } }] }), { status: 200 });
    }) as typeof fetch;
    const placed = await recordJobPin(
      job({
        id: "house_geocode",
        address: { street: STREET, city: "Warwick", state: "RI", zip: "02889" },
        job_fields: { job_type: { name: "Gutter Clean" } },
      }),
      [],
      fetcher,
    );
    delete process.env.GOOGLE_PLACES_API_KEY;
    expect(placed).toBe(true);
    expect(calls[0].url).toBe("https://places.googleapis.com/v1/places:searchText");
    expect(calls[0].fieldMask).toBe("places.location,places.addressComponents");
    const pin = listJobPins().find((item) => item.service === "gutter-cleaning" && item.town === "Warwick");
    const saved = getDb().prepare(`SELECT lat, lng FROM job_pins WHERE hcp_job_id = 'house_geocode'`).get() as { lat: number; lng: number };
    const center = { lat: 41.7001, lng: -71.4162 };
    expect(distanceFeet(saved, house)).toBeGreaterThan(0.15 * 5280 - 40);
    expect(distanceFeet(saved, house)).toBeLessThan(0.3 * 5280 + 40);
    expect(distanceFeet(saved, center)).toBeGreaterThan(5280);
    expect(pin).toBeTruthy();

    process.env.GOOGLE_PLACES_API_KEY = "places-test-key";
    const townFetcher = (async () =>
      new Response(
        JSON.stringify({
          places: [
            {
              location: { latitude: center.lat, longitude: center.lng },
              addressComponents: [{ shortText: "RI", types: ["administrative_area_level_1"] }],
            },
          ],
        }),
        { status: 200 },
      )) as typeof fetch;
    const nearCenter = await recordJobPin(
      job({
        id: "town_center_geocode",
        address: { street: "1 Main Street", city: "Warwick", state: "RI", zip: "02889" },
        job_fields: { job_type: { name: "Roof Wash" } },
      }),
      [],
      townFetcher,
    );
    delete process.env.GOOGLE_PLACES_API_KEY;
    expect(nearCenter).toBe(true);
    const centerPin = getDb().prepare(`SELECT lat, lng FROM job_pins WHERE hcp_job_id = 'town_center_geocode'`).get() as { lat: number; lng: number };
    expect(distanceFeet(centerPin, center)).toBeGreaterThan(0.15 * 5280 - 40);
    expect(distanceFeet(centerPin, center)).toBeLessThan(0.3 * 5280 + 40);
  });

  it("drops takedown-only jobs from the map and keeps the other service on a mixed job", async () => {
    const takedown = await recordJobPin(
      job({
        id: "takedown_only",
        job_fields: { job_type: { name: "Christmas Light Takedown" } },
        address: { city: "Warwick", state: "RI", zip: "02889", latitude: HOUSE.lat, longitude: HOUSE.lng },
      }),
    );
    const mixed = await recordJobPin(
      job({
        id: "takedown_mixed",
        description: "Gutter cleaning and christmas light takedown",
        address: { city: "Warwick", state: "RI", zip: "02889", latitude: HOUSE.lat, longitude: HOUSE.lng },
      }),
    );
    expect(takedown).toBe(false);
    expect(mixed).toBe(true);
    expect(isTakedownOnlyJob(job({ id: "takedown_only", job_fields: { job_type: { name: "Christmas Light Takedown" } } }))).toBe(true);
    const now = new Date().toISOString();
    getDb()
      .prepare(
        `INSERT INTO jobs (id, title, description, town, town_slug, state, zip, exact_lat, exact_lng, pin_mode, status, service_labels, slug, created_at, updated_at)
         VALUES (?, ?, '', 'Warwick', 'warwick', 'RI', '02889', 41.7, -71.42, 'offset', 'published', ?, ?, ?, ?)`,
      )
      .run("story_takedown", "Light takedown", JSON.stringify(["Christmas Light Takedown"]), "light-takedown", now, now);
    getDb()
      .prepare(
        `INSERT INTO jobs (id, title, description, town, town_slug, state, zip, exact_lat, exact_lng, pin_mode, status, service_labels, slug, created_at, updated_at)
         VALUES (?, ?, '', 'Warwick', 'warwick', 'RI', '02889', 41.71, -71.43, 'offset', 'published', ?, ?, ?, ?)`,
      )
      .run("story_mixed", "Gutters and lights", JSON.stringify(["Gutter Cleaning", "Christmas Light Takedown"]), "gutters-and-lights", now, now);
    const map = listMapPins({ base: "https://jobs.example" });
    expect(map.jobPins.some((pin) => pin.id && pin.service === "christmas-light-takedown")).toBe(false);
    expect(map.jobPins.some((pin) => pin.service === "gutter-cleaning" && pin.town === "Warwick")).toBe(true);
    expect(map.nearbyPins.some((pin) => pin.services.includes("Christmas Light Takedown"))).toBe(false);
    expect(map.nearbyPins.some((pin) => pin.services.includes("Gutter Cleaning"))).toBe(true);
    expect(map.services.some((service) => service.slug === "christmas-light-takedown")).toBe(false);
    expect(map.services.some((service) => service.slug === "christmas-light-installation" || service.slug === "gutter-cleaning")).toBe(true);
    expect(map.pins.some((pin) => pin.jobs.some((card) => card.slug === "light-takedown"))).toBe(false);
    const mixedStory = map.pins.find((pin) => pin.jobs.some((card) => card.slug === "gutters-and-lights"));
    expect(mixedStory?.jobs[0].serviceLabels).toEqual(["Gutter Cleaning"]);
    getDb()
      .prepare(
        `INSERT INTO job_pins (pin_key, hcp_job_id, completed_month, town, town_slug, state, zip, services, service, lat, lng, updated_at)
         VALUES ('${"c".repeat(64)}', 'takedown_stored', '2026-04', 'Warwick', 'warwick', 'RI', '02889', '["christmas-light-takedown"]', 'christmas-light-takedown', 41.7, -71.42, ?)`,
      )
      .run(now);
    const seen: string[] = [];
    await backfillPinPreviews(
      {
        getJob: async (id: string) => {
          seen.push(id);
          return job({ id });
        },
        download: async () => null,
      } as unknown as HcpClient,
      { caller: async () => ({ content: "{}", promptTokens: 0, completionTokens: 0 }) },
    );
    expect(seen).not.toContain("takedown_stored");
    expect(listJobPins().some((pin) => pin.service === "christmas-light-takedown")).toBe(false);
  });

  it("rejects a house geocode more than 15 miles away or in another state", async () => {
    process.env.GOOGLE_PLACES_API_KEY = "places-test-key";
    const exeter = townCenter("Exeter", "RI")!;
    const outlier = { lat: 41.779, lng: -72.636 };
    const errors: string[] = [];
    const errorSpy = console.error;
    console.error = (...args: unknown[]) => {
      errors.push(args.map(String).join(" "));
    };
    const fetcher = (async () =>
      new Response(
        JSON.stringify({
          places: [
            {
              location: { latitude: outlier.lat, longitude: outlier.lng },
              addressComponents: [{ shortText: "CT", types: ["administrative_area_level_1"] }],
            },
          ],
        }),
        { status: 200 },
      )) as typeof fetch;
    const placed = await recordJobPin(
      job({
        id: "exeter_outlier",
        address: { street: "9 Pine Street", city: "Exeter", state: "RI", zip: "02822" },
        job_fields: { job_type: { name: "Gutter Clean" } },
      }),
      [],
      fetcher,
    );
    console.error = errorSpy;
    expect(placed).toBe(true);
    const saved = getDb().prepare(`SELECT lat, lng FROM job_pins WHERE hcp_job_id = 'exeter_outlier'`).get() as { lat: number; lng: number };
    expect(distanceFeet(saved, exeter)).toBeLessThan(0.3 * 5280 + 40);
    expect(distanceFeet(saved, outlier)).toBeGreaterThan(15 * 5280);
    expect(errors.join(" ")).toContain("15 miles");
    expect(errors.join(" ")).not.toContain("9 Pine Street");
    expect(errors.join(" ")).not.toContain("places-test-key");

    const wrongState = (async () =>
      new Response(
        JSON.stringify({
          places: [
            {
              location: { latitude: 41.816, longitude: -71.416 },
              addressComponents: [{ shortText: "CT", types: ["administrative_area_level_1"] }],
            },
          ],
        }),
        { status: 200 },
      )) as typeof fetch;
    const warwick = await recordJobPin(
      job({
        id: "warwick_wrong_state",
        address: { street: "4 Oak Street", city: "Warwick", state: "RI", zip: "02889" },
        job_fields: { job_type: { name: "Roof Wash" } },
      }),
      [],
      wrongState,
    );
    delete process.env.GOOGLE_PLACES_API_KEY;
    expect(warwick).toBe(true);
    const warwickPin = getDb().prepare(`SELECT lat, lng FROM job_pins WHERE hcp_job_id = 'warwick_wrong_state'`).get() as { lat: number; lng: number };
    expect(distanceFeet(warwickPin, townCenter("Warwick", "RI")!)).toBeLessThan(0.3 * 5280 + 40);
    expect(distanceFeet(warwickPin, { lat: 41.816, lng: -71.416 })).toBeGreaterThan(5280);

    getDb().prepare(`INSERT INTO town_geocodes (town_slug, state, lat, lng) VALUES ('quahog', 'RI', 41.55, -71.45)`).run();
    process.env.GOOGLE_PLACES_API_KEY = "places-test-key";
    const cachedTown = await recordJobPin(
      job({
        id: "quahog_far",
        address: { street: "2 School Street", city: "Quahog", state: "RI", zip: "" },
        job_fields: { job_type: { name: "Gutter Clean" } },
      }),
      [],
      (async () =>
        new Response(JSON.stringify({ places: [{ location: { latitude: 42.2, longitude: -71.45 } }] }), { status: 200 })) as typeof fetch,
    );
    delete process.env.GOOGLE_PLACES_API_KEY;
    expect(cachedTown).toBe(true);
    const quahog = getDb().prepare(`SELECT lat, lng FROM job_pins WHERE hcp_job_id = 'quahog_far'`).get() as { lat: number; lng: number };
    expect(distanceFeet(quahog, { lat: 41.55, lng: -71.45 })).toBeLessThan(0.3 * 5280 + 40);
  });

  it("moves an already stored outlier back to the town on the next sync", async () => {
    const exeter = townCenter("Exeter", "RI")!;
    const key = "a".repeat(64);
    getDb()
      .prepare(
        `INSERT INTO job_pins (pin_key, hcp_job_id, completed_month, town, town_slug, state, zip, services, service, lat, lng, updated_at)
         VALUES (?, 'stored_outlier', '2026-03', 'Exeter', 'exeter', 'RI', '02822', '["gutter-cleaning"]', 'gutter-cleaning', 41.779, -72.636, '2026-03-01T00:00:00.000Z')`,
      )
      .run(key);
    expect(revalidateStoredPinLocations()).toBe(1);
    const moved = getDb().prepare(`SELECT lat, lng FROM job_pins WHERE hcp_job_id = 'stored_outlier'`).get() as { lat: number; lng: number };
    expect(distanceFeet(moved, exeter)).toBeLessThan(0.3 * 5280 + 40);
    expect(distanceFeet(moved, { lat: 41.779, lng: -72.636 })).toBeGreaterThan(15 * 5280);

    getDb().prepare(`UPDATE job_pins SET lat = 41.779, lng = -72.636 WHERE hcp_job_id = 'stored_outlier'`).run();
    getDb().prepare(`INSERT INTO settings (key, value) VALUES ('job_pin_cursor', '2026-12-01T00:00:00.000Z') ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run();
    getDb().prepare(`INSERT INTO settings (key, value) VALUES ('job_pin_cursor_reset_v2', '1') ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run();
    getDb().prepare(`INSERT INTO settings (key, value) VALUES ('job_pin_map_rules_v3', '1') ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run();
    getDb().prepare(`INSERT INTO settings (key, value) VALUES ('job_pin_light_rules_v4', '1') ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run();
    const client: HcpClient = {
      listPinJobs: async () => ({ jobs: [], page: 1, totalPages: 1 }),
      listCompletedJobs: async () => ({ jobs: [], page: 1, totalPages: 1 }),
      getJob: async () => job({ id: "unused" }),
      download: async () => null,
    };
    const result = await syncJobPins(client);
    expect(result.full).toBe(false);
    const afterSync = getDb().prepare(`SELECT lat, lng FROM job_pins WHERE hcp_job_id = 'stored_outlier'`).get() as { lat: number; lng: number };
    expect(distanceFeet(afterSync, exeter)).toBeLessThan(0.3 * 5280 + 40);
  });

  it("resolves the added villages and cities", () => {
    expect(townCenter("Wakefield", "RI")).toEqual({ lat: 41.4375, lng: -71.5003 });
    expect(townCenter("Saunderstown", "RI")).toEqual({ lat: 41.5104, lng: -71.4248 });
    expect(townCenter("Greenville", "RI")).toEqual({ lat: 41.8715, lng: -71.5528 });
    expect(townCenter("Boston", "MA")).toEqual({ lat: 42.3601, lng: -71.0589 });
    expect(townCenter("Sutton", "MA")).toEqual({ lat: 42.1501, lng: -71.7634 });
    expect(townCenter("Worcester", "MA")).toEqual({ lat: 42.2626, lng: -71.8023 });
    expect(townByZip("02879")?.name).toBe("South Kingstown");
    expect(townByZip("02828")?.name).toBe("Smithfield");
    expect(townByZip("02874")?.name).toBe("Saunderstown");
    expect(townByZip("01590")?.name).toBe("Sutton");
    expect(townByZip("01608")?.name).toBe("Worcester");
  });

  it("keeps Christmas Light Removal off the map and does not relabel it as installation", async () => {
    const takedownLines = lineItemNames({
      line_items: [
        {
          category: linesFixture.takedown.category,
          name: linesFixture.takedown.name,
          description: linesFixture.takedown.description,
        },
      ],
    });
    expect(takedownLines[0]).toBe(linesFixture.takedown.invoiceNames[0]);
    expect(takedownLines).toContain(linesFixture.takedown.description);
    const invoiceLines = invoiceItemNames({
      invoices: [{ items: [{ name: linesFixture.takedown.invoiceNames[1], description: linesFixture.takedown.description }] }],
    });
    expect(invoiceLines).toContain("Christmas Light Removal");

    const removal = jobPinDraft(
      job({
        id: "removal_march",
        work_timestamps: { completed_at: "2026-03-11T15:00:00.000Z" },
        job_fields: { job_type: { name: "Christmas Lights" } },
        tags: ["Christmas Lights"],
        description: "",
      }),
      takedownLines,
    );
    expect(removal.ok).toBe(false);
    expect(isTakedownOnlyJob(job({ id: "removal_march", work_timestamps: { completed_at: "2026-03-11T15:00:00.000Z" } }), takedownLines)).toBe(true);

    const installLines = lineItemNames({
      line_items: [{ name: linesFixture.installation.name, description: linesFixture.installation.description }],
    });
    const november = jobPinDraft(
      job({
        id: "install_nov",
        work_timestamps: { completed_at: "2026-11-20T15:00:00.000Z" },
        job_fields: { job_type: { name: "Christmas Light Install" } },
      }),
      installLines,
    );
    expect(november.ok).toBe(true);
    if (november.ok) expect(november.pin.service).toBe("christmas-light-installation");

    const winterNameOnly = jobPinDraft(
      job({
        id: "lights_feb",
        work_timestamps: { completed_at: "2026-02-02T15:00:00.000Z" },
        job_fields: { job_type: { name: "Christmas Lights" } },
        description: "",
      }),
    );
    expect(winterNameOnly.ok).toBe(false);

    const winterInstall = jobPinDraft(
      job({
        id: "install_feb",
        work_timestamps: { completed_at: "2026-02-02T15:00:00.000Z" },
        description: "",
      }),
      installLines,
    );
    expect(winterInstall.ok).toBe(true);
    if (winterInstall.ok) expect(winterInstall.pin.service).toBe("christmas-light-installation");

    const mixed = jobPinDraft(
      job({
        id: "mixed_jan",
        work_timestamps: { completed_at: "2026-01-15T15:00:00.000Z" },
        description: "",
      }),
      [...takedownLines, "Gutter Cleaning"],
    );
    expect(mixed.ok).toBe(true);
    if (mixed.ok) {
      expect(mixed.pin.service).toBe("gutter-cleaning");
      expect(mixed.services).not.toContain("christmas-light-installation");
      expect(mixed.services).not.toContain("christmas-light-takedown");
    }

    for (const row of linesFixture.notLights) {
      const draft = jobPinDraft(
        job({
          id: `not_lights_${row.name.slice(0, 12)}`,
          work_timestamps: { completed_at: "2026-03-01T15:00:00.000Z" },
          job_fields: { job_type: { name: row.name } },
          description: row.description,
        }),
      );
      if (draft.ok) expect(draft.pin.service).not.toBe("christmas-light-installation");
    }

    getDb().prepare(`INSERT INTO settings (key, value) VALUES ('job_pin_cursor_reset_v2', '1') ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run();
    getDb().prepare(`INSERT INTO settings (key, value) VALUES ('job_pin_map_rules_v3', '1') ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run();
    getDb().prepare(`DELETE FROM settings WHERE key = 'job_pin_light_rules_v4'`).run();
    getDb().prepare(`DELETE FROM settings WHERE key = 'job_pin_cursor'`).run();
    const looked: string[] = [];
    const client: HcpClient = {
      listPinJobs: async () => ({
        jobs: [
          job({
            id: "sync_removal",
            work_timestamps: { completed_at: "2026-01-20T15:00:00.000Z" },
            updated_at: "2026-01-20T15:00:00.000Z",
            job_fields: { job_type: { name: "Christmas Lights" } },
            description: "",
          }),
        ],
        page: 1,
        totalPages: 1,
      }),
      listCompletedJobs: async () => ({ jobs: [], page: 1, totalPages: 1 }),
      getJob: async () => job({ id: "sync_removal" }),
      getLineItems: async (id: string) => {
        looked.push(id);
        return takedownLines;
      },
      download: async () => null,
    };
    const result = await syncJobPins(client);
    expect(result.full).toBe(true);
    expect(looked).toContain("sync_removal");
    expect(listJobPins().some((pin) => pin.service === "christmas-light-installation" && pin.town === "Warwick" && pin.month === "January 2026")).toBe(false);
    const flag = getDb().prepare(`SELECT value FROM settings WHERE key = 'job_pin_light_rules_v4'`).get() as { value: string };
    expect(flag.value).toBe("1");
  });

  it("resumes an interrupted light-rules pass and reuses cached line items", async () => {
    getDb().prepare(`INSERT INTO settings (key, value) VALUES ('job_pin_cursor_reset_v2', '1') ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run();
    getDb().prepare(`INSERT INTO settings (key, value) VALUES ('job_pin_map_rules_v3', '1') ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run();
    getDb().prepare(`DELETE FROM settings WHERE key = 'job_pin_light_rules_v4'`).run();
    getDb().prepare(`DELETE FROM settings WHERE key = 'job_pin_light_rules_v4_progress'`).run();
    const lights = job({
      id: "resume_lights",
      updated_at: "2026-11-02T00:00:00.000Z",
      work_timestamps: { completed_at: "2026-11-02T15:00:00.000Z" },
      job_fields: { job_type: { name: "Christmas Light Install" } },
      description: "",
    });
    const later = job({
      id: "resume_window",
      updated_at: "2026-10-02T00:00:00.000Z",
      work_timestamps: { completed_at: "2026-10-02T15:00:00.000Z" },
      job_fields: { job_type: { name: "Window Cleaning" } },
    });
    let failPage2 = true;
    const pages: number[] = [];
    const looked: string[] = [];
    const client: HcpClient = {
      listPinJobs: async (page) => {
        pages.push(page);
        if (page === 1) return { jobs: [lights], page: 1, totalPages: 2 };
        if (failPage2) throw new Error("Housecall Pro request failed (429)");
        return { jobs: [later], page: 2, totalPages: 2 };
      },
      listCompletedJobs: async () => ({ jobs: [], page: 1, totalPages: 1 }),
      getJob: async () => lights,
      getLineItems: async (id: string) => {
        looked.push(id);
        return ["Christmas Light Installation on the eaves"];
      },
      download: async () => null,
    };
    await expect(syncJobPins(client)).rejects.toThrow(/429/);
    expect(getDb().prepare(`SELECT value FROM settings WHERE key = 'job_pin_light_rules_v4'`).get()).toBeUndefined();
    const progress = JSON.parse(
      (getDb().prepare(`SELECT value FROM settings WHERE key = 'job_pin_light_rules_v4_progress'`).get() as { value: string }).value,
    ) as { page: number; jobId: string };
    expect(progress).toMatchObject({ page: 1, jobId: "resume_lights" });
    expect(looked).toEqual(["resume_lights"]);

    failPage2 = false;
    const resumed = await syncJobPins(client);
    expect(resumed.full).toBe(true);
    expect(pages).toEqual([1, 2, 1, 2]);
    expect(looked).toEqual(["resume_lights"]);
    expect((getDb().prepare(`SELECT value FROM settings WHERE key = 'job_pin_light_rules_v4'`).get() as { value: string }).value).toBe("1");
    expect(getDb().prepare(`SELECT value FROM settings WHERE key = 'job_pin_light_rules_v4_progress'`).get()).toBeUndefined();

    getDb().prepare(`DELETE FROM settings WHERE key = 'job_pin_light_rules_v4'`).run();
    const cached = await syncJobPins({
      ...client,
      listPinJobs: async () => ({ jobs: [lights], page: 1, totalPages: 1 }),
    });
    expect(cached.lineLookups).toBe(0);
    expect(looked).toEqual(["resume_lights"]);
    expect(listJobPins().some((pin) => pin.service === "christmas-light-installation")).toBe(true);
  });
});
