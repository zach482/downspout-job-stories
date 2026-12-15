import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, dbFile, getDb } from "../src/lib/db";
import type { HcpClient, HcpJob } from "../src/lib/hcp";
import {
  centroidFromGeocode,
  jobPinDraft,
  jitterTown,
  listJobPinGroups,
  syncJobPins,
} from "../src/lib/job-pins";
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
    address: { city: "Warwick", state: "RI", zip: "02889" },
    tags: [],
    ...partial,
  };
}

describe("completed job pins", () => {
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

  it("drops canceled, unscheduled, and equipment-only jobs", () => {
    expect(jobPinDraft(job({ id: "c1", work_status: "canceled", tags: ["Gutter Cleaning"] })).ok).toBe(false);
    expect(jobPinDraft(job({ id: "u1", work_status: "unscheduled", tags: ["Roof Wash"] })).ok).toBe(false);
    expect(jobPinDraft(job({ id: "s1", work_status: "scheduled", job_fields: { job_type: { name: "Gutter Clean" } } })).ok).toBe(false);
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
    const gutter = jobPinDraft(job({ id: "g1", job_fields: { job_type: { name: "Gutter Clean" } } }));
    expect(gutter.ok).toBe(true);
    if (gutter.ok) expect(gutter.pin.services).toEqual(["gutter-cleaning"]);
    const lights = jobPinDraft(
      job({
        id: "lights",
        job_fields: { job_type: { name: "Exterior service" } },
        description: "Hung C9 lights along the roof and around the windows.",
        address: { city: "Groton", state: "CT", zip: "06340", street: STREET, latitude: HOUSE.lat, longitude: HOUSE.lng },
      }),
    );
    expect(lights.ok).toBe(true);
    if (lights.ok) expect(lights.pin.services).toEqual(["christmas-light-installation"]);
  });

  it("jitters once per town, inside a 0.3 to 1 mile ring, and ignores the house", () => {
    const center = townCenter("Warwick", "RI");
    expect(center).not.toBeNull();
    const first = jitterTown("Warwick", "RI", center!.lat, center!.lng);
    const second = jitterTown("Warwick", "RI", center!.lat, center!.lng);
    expect(second).toEqual(first);
    const other = jitterTown("Groton", "CT", center!.lat, center!.lng);
    expect(other).not.toEqual(first);
    const feet = distanceFeet(center!, first);
    expect(feet).toBeGreaterThan(0.3 * 5280 - 30);
    expect(feet).toBeLessThan(5280 + 30);
    expect(distanceFeet(first, HOUSE)).toBeGreaterThan(1000);
    expect(first.lat).not.toBe(HOUSE.lat);
    expect(first.lng).not.toBe(HOUSE.lng);
  });

  it("rejects a street-level geocode", () => {
    expect(
      centroidFromGeocode({
        results: [{ types: ["street_address"], geometry: { location: HOUSE } }],
      }),
    ).toBeNull();
    expect(
      centroidFromGeocode({
        results: [{ types: ["locality", "political"], geometry: { location: { lat: 42.01, lng: -71.02 } } }],
      }),
    ).toEqual({ lat: 42.01, lng: -71.02 });
  });

  it("syncs every completed job past SYNC_MAX_JOBS without Grok or customer fields", async () => {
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
        address: {
          street: STREET,
          city: "Warwick",
          state: "RI",
          zip: "02889",
          latitude: HOUSE.lat,
          longitude: HOUSE.lng,
        },
        customer: { first_name: "Zephyrine", last_name: "Quillhouse", email: EMAIL, mobile_number: PHONE },
        updated_at: "2026-09-01T00:00:00.000Z",
      }),
      job({
        id: "pin_equipment",
        job_fields: { job_type: { name: "Pipeline Automation" } },
        description: "Boom lift",
        updated_at: "2026-08-01T00:00:00.000Z",
      }),
      job({ id: "pin_canceled", work_status: "canceled", tags: ["Roof Wash"], updated_at: "2026-08-02T00:00:00.000Z" }),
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
    const ambiguous = job({
      id: "pin_lines",
      job_fields: { job_type: { name: "Exterior service" } },
      description: "",
      updated_at: "2026-07-01T00:00:00.000Z",
    });
    jobs.push(ambiguous);
    const result = await syncJobPins(client);
    global.fetch = original;
    expect(fetches.some((url) => url.includes("api.x.ai"))).toBe(false);
    expect(result.kept).toBe(4);
    expect(lineLookups).toBe(2);
    const groups = listJobPinGroups();
    expect(groups).toHaveLength(1);
    expect(groups[0].town).toBe("Warwick");
    expect(groups[0].total).toBe(4);
    expect(groups[0].services.map((service) => `${service.label} ${service.count}`).join(", ")).toBe(
      "Gutter Cleaning 2, Christmas Light Installation 1, Roof Wash 1",
    );
    expect(groups[0].summary).toBe("4 jobs in Warwick: Gutter Cleaning 2, Christmas Light Installation 1, Roof Wash 1");
    expect(groups[0].recent).toBe("November 2026");
    const again = listJobPinGroups()[0];
    expect(again.lat).toBe(groups[0].lat);
    expect(again.lng).toBe(groups[0].lng);
    const filtered = listJobPinGroups({ service: "gutter-cleaning" });
    expect(filtered[0].total).toBe(2);
    expect(filtered[0].summary).toBe("2 jobs in Warwick: Gutter Cleaning 2");

    getDb().pragma("wal_checkpoint(TRUNCATE)");
    const raw = fs.readFileSync(dbFile());
    for (const secret of [STREET, EMAIL, PHONE, NAME, "pin_lights", "pin_gutter_a", String(HOUSE.lat), String(HOUSE.lng)]) {
      expect(raw.includes(Buffer.from(secret)), secret).toBe(false);
    }
    const payload = JSON.stringify(listMapPins({ base: "http://localhost:3000" }).jobPins);
    for (const secret of [STREET, EMAIL, PHONE, NAME, "pin_lights", "href", "http"]) {
      expect(payload).not.toContain(secret);
    }
    expect(payload).not.toContain(String(HOUSE.lat));
  });

  it("stops incremental paging once jobs are older than the cursor", async () => {
    const pages: number[] = [];
    const older = job({ id: "old_1", updated_at: "2020-01-01T00:00:00.000Z", job_fields: { job_type: { name: "Window Cleaning" } } });
    const client: HcpClient = {
      listCompletedJobs: async () => ({ jobs: [], page: 1, totalPages: 1 }),
      listPinJobs: async (page) => {
        pages.push(page);
        if (page === 1) {
          return {
            jobs: [
              job({ id: "new_1", updated_at: "2026-12-01T00:00:00.000Z", job_fields: { job_type: { name: "House Wash" } } }),
              older,
            ],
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
    expect(listJobPinGroups({ service: "house-wash" })[0].total).toBe(1);
  });

  it("keeps a full town map small", () => {
    const db = getDb();
    const insert = db.prepare(
      `INSERT OR REPLACE INTO job_pins (pin_key, completed_month, town, town_slug, state, zip, services, updated_at)
       VALUES (?, '2026-11', ?, ?, ?, ?, ?, '2026-11-02T00:00:00.000Z')`,
    );
    for (const town of TOWN_CENTERS) {
      const draft = jobPinDraft(
        job({
          id: `bulk_${town.state}_${town.name}`,
          address: { city: town.name, state: town.state, zip: town.zips[0] || "" },
          tags: ["Gutter Cleaning", "Roof Wash", "House Wash", "Christmas Lights"],
          job_fields: { job_type: { name: "Gutter Clean" } },
        }),
      );
      if (!draft.ok) continue;
      insert.run(draft.pin.pinKey, draft.pin.town, draft.pin.townSlug, draft.pin.state, draft.pin.zip, JSON.stringify(draft.pin.services));
    }
    const body = listMapPins({ base: "http://localhost:3000" });
    const bytes = Buffer.byteLength(JSON.stringify({ pins: body.pins, jobPins: body.jobPins }));
    const jobBytes = Buffer.byteLength(JSON.stringify(body.jobPins));
    console.log(`map jobPins towns=${body.jobPins.length} jobBytes=${jobBytes} withStories=${bytes}`);
    expect(body.jobPins.length).toBeGreaterThan(40);
    expect(jobBytes).toBeLessThan(80_000);
    expect(JSON.stringify(body.jobPins)).not.toContain(STREET);
  });
});
