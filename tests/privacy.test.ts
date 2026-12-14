import fs from "fs";
import os from "os";
import path from "path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, dbFile, getDb } from "../src/lib/db";
import type { HcpJob } from "../src/lib/hcp";
import { listMapPins, listPublicCards } from "../src/lib/jobs";
import { distanceFeet } from "../src/lib/privacy";
import { updateSettings } from "../src/lib/settings";
import { ingestHcpJob } from "../src/lib/sync";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-privacy-"));
const STREET = "742 Evergreen Terrace";
const EMAIL = "zephyrine.quillhouse@example.com";
const PHONE = "401-555-0148";
const NAME = "Zephyrine Quillhouse";
const LAT = 41.712345;
const LNG = -71.456789;

function job(id: string, statusNote = ""): HcpJob {
  return {
    id,
    description: `${statusNote} Please wash ${STREET}. Email ${EMAIL} or call ${PHONE}. Thanks ${NAME}.`,
    work_status: "completed",
    work_timestamps: { completed_at: "2026-08-15T16:00:00.000Z" },
    address: {
      street: STREET,
      street_line_2: "Unit 2",
      city: "Warwick",
      state: "Rhode Island",
      zip: "02889-1234",
      latitude: String(LAT),
      longitude: String(LNG),
    },
    customer: {
      first_name: "Zephyrine",
      last_name: "Quillhouse",
      email: EMAIL,
      mobile_number: PHONE,
      home_number: "401-555-0199",
    },
    tags: ["Roof Wash", "Residential", "5 Star Review"],
    job_fields: { job_type: { name: "Washing" } },
    attachments: id === "job_public_a" ? [{ id: "att_1", file_name: "after.jpg", url: "https://files.example/a.jpg", file_type: "image/jpeg" }] : [],
  };
}

const forbiddenKey = /street|email|phone|mobile|customer|first_?name|last_?name|latitude|longitude|exact_?lat|exact_?lng|address/i;

function walk(value: unknown): void {
  if (Array.isArray(value)) {
    value.forEach(walk);
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    expect(key, `public field ${key}`).not.toMatch(forbiddenKey);
    if (typeof child === "string") {
      expect(child).not.toContain(STREET);
      expect(child).not.toContain(EMAIL);
      expect(child).not.toContain(PHONE);
      expect(child).not.toContain(NAME);
      expect(child).not.toContain("401-555-0199");
      expect(child).not.toContain(String(LAT));
      expect(child).not.toContain(String(LNG));
    }
    walk(child);
  }
}

describe("public privacy guarantees", () => {
  beforeAll(async () => {
    process.env.DATA_DIR = dir;
    process.env.DISABLE_AUTO_SEED = "1";
    process.env.PIN_SALT = "privacy-test-salt";
    closeDb();
    updateSettings({ autoPublish: true, privacyOffsetFeet: 500 });
    const jpeg = await sharp({
      create: { width: 16, height: 16, channels: 3, background: "#00b2e2" },
    })
      .jpeg()
      .toBuffer();
    await ingestHcpJob(job("job_public_a"), {
      download: async () => ({ body: jpeg, contentType: "image/jpeg" }),
    });
    await ingestHcpJob(job("job_public_b", "Second visit."), { download: async () => null });
    updateSettings({ autoPublish: false });
    await ingestHcpJob(job("job_draft"), { download: async () => null });
  });

  afterAll(() => {
    closeDb();
  });

  it("keeps customer details out of the database and out of public payloads", async () => {
    getDb().pragma("wal_checkpoint(TRUNCATE)");
    const raw = fs.readFileSync(dbFile());
    for (const secret of [STREET, EMAIL, PHONE, NAME, "Unit 2", "401-555-0199"]) {
      expect(raw.includes(Buffer.from(secret)), secret).toBe(false);
    }

    const map = listMapPins({ base: "http://localhost:3000" });
    const cards = listPublicCards({ base: "http://localhost:3000" });
    walk(map);
    walk(cards);
    expect(map.pins).toHaveLength(1);
    expect(map.pins[0].jobCount).toBe(2);
    expect(map.maxZoom).toBeLessThanOrEqual(18);

    const pin = map.pins[0];
    const feet = distanceFeet(pin, { lat: LAT, lng: LNG });
    expect(feet).toBeGreaterThan(480);
    expect(feet).toBeLessThan(520);
    expect(pin.lat).not.toBeCloseTo(LAT, 4);
    expect(pin.lng).not.toBeCloseTo(LNG, 4);
    expect(pin.locationLabel).toBe("Warwick, RI 02889");
    expect(cards.every((card) => !("lat" in card) && !("lng" in card))).toBe(true);

    const { GET } = await import("../src/app/api/public/map/route");
    const response = await GET(new Request("http://localhost:3000/api/public/map"));
    const body = await response.json();
    walk(body);
    expect(JSON.stringify(body)).not.toContain(STREET);
    expect(JSON.stringify(body)).not.toContain(EMAIL);
  });

  it("leaves drafts off the public map", () => {
    const map = listMapPins({ base: "http://localhost:3000" });
    const ids = map.pins.flatMap((pin) => pin.jobs.map((item) => item.id));
    const draft = getDb().prepare(`SELECT id, status FROM jobs WHERE hcp_job_id = 'job_draft'`).get() as {
      id: string;
      status: string;
    };
    expect(draft.status).toBe("draft");
    expect(ids).not.toContain(draft.id);
  });
});
