import fs from "fs";
import os from "os";
import path from "path";
import zlib from "zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, dbFile, getDb } from "../src/lib/db";
import type { HcpClient, HcpJob } from "../src/lib/hcp";
import { centroidFromGeocode, jobPinDraft, jitterJob, listJobPins, listNearbyPins, publicPinId, recordJobPin, syncJobPins } from "../src/lib/job-pins";
import { listMapPins } from "../src/lib/jobs";
import { distanceFeet } from "../src/lib/privacy";
import { syncJobLimit } from "../src/lib/sync";
import { townCenter, TOWN_CENTERS } from "../src/lib/towns";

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
    expect(lineLookups).toBe(2);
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

  it("jitters a geocoded house, and ignores a result that is only the town center", async () => {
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
    expect(calls[0].fieldMask).toBe("places.location");
    const pin = listJobPins().find((item) => item.service === "gutter-cleaning" && item.town === "Warwick");
    const saved = getDb().prepare(`SELECT lat, lng FROM job_pins WHERE hcp_job_id = 'house_geocode'`).get() as { lat: number; lng: number };
    const center = { lat: 41.7001, lng: -71.4162 };
    expect(distanceFeet(saved, house)).toBeGreaterThan(0.15 * 5280 - 40);
    expect(distanceFeet(saved, house)).toBeLessThan(0.3 * 5280 + 40);
    expect(distanceFeet(saved, center)).toBeGreaterThan(5280);
    expect(pin).toBeTruthy();

    process.env.GOOGLE_PLACES_API_KEY = "places-test-key";
    const townFetcher = (async () =>
      new Response(JSON.stringify({ places: [{ location: { latitude: center.lat, longitude: center.lng } }] }), { status: 200 })) as typeof fetch;
    const errors: string[] = [];
    const errorSpy = console.error;
    console.error = (...args: unknown[]) => {
      errors.push(args.map(String).join(" "));
    };
    const rejected = await recordJobPin(
      job({
        id: "town_center_geocode",
        address: { street: "1 Main Street", city: "Warwick", state: "RI", zip: "02889" },
        job_fields: { job_type: { name: "Roof Wash" } },
      }),
      [],
      townFetcher,
    );
    console.error = errorSpy;
    delete process.env.GOOGLE_PLACES_API_KEY;
    expect(rejected).toBe(false);
    expect(getDb().prepare(`SELECT pin_key FROM job_pins WHERE hcp_job_id = 'town_center_geocode'`).get()).toBeUndefined();
    expect(errors.join(" ")).toContain("town center");
    expect(errors.join(" ")).not.toContain("1 Main Street");
    expect(errors.join(" ")).not.toContain("places-test-key");
  });
});
