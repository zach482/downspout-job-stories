import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as getFeatured, OPTIONS as optionsFeatured } from "../src/app/api/public/featured/route";
import { GET as getServices } from "../src/app/api/public/services/route";
import { closeDb, getDb } from "../src/lib/db";
import type { HcpJob } from "../src/lib/hcp";
import { addPhoto, listFeaturedProjects, listHubServices } from "../src/lib/jobs";
import { PROJECT_SERVICES, serviceMatches } from "../src/lib/services";
import { updateSettings } from "../src/lib/settings";
import { ingestHcpJob } from "../src/lib/sync";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-featured-"));
const EXACT_LAT = 41.712345;
const EXACT_LNG = -71.456789;
const SECRET_REVIEW = "Unconfirmed secret review body";
const MANUAL_NAME = "Zephyrine Quillhouse";
const MANUAL_TEXT = "Private manual review text";

function hcp(id: string, town: string, jobType: string, tags: string[]): HcpJob {
  return {
    id,
    description: `Finished work in ${town}.`,
    work_status: "completed",
    work_timestamps: { completed_at: "2026-08-15T16:00:00.000Z" },
    address: {
      street: "18 Bayberry Lane",
      city: town,
      state: "RI",
      zip: "02889",
      latitude: EXACT_LAT,
      longitude: EXACT_LNG,
    },
    customer: { first_name: "Zephyrine", last_name: "Quillhouse", email: "secret.person@example.com", mobile_number: "401-555-0148" },
    job_fields: { job_type: { name: jobType } },
    tags,
  };
}

async function save(job: HcpJob, source = "hcp"): Promise<string> {
  const result = await ingestHcpJob(job, { source, photos: false });
  return result.id;
}

describe("projects hub", () => {
  let roofId = "";

  beforeAll(async () => {
    process.env.DATA_DIR = dir;
    process.env.DISABLE_AUTO_SEED = "1";
    process.env.PIN_SALT = "featured-test-salt";
    closeDb();
    updateSettings({ autoPublish: false, privacyOffsetFeet: 500 });
    roofId = await save(hcp("job_roof", "Warwick", "Washing", ["Roof Wash", "Residential"]));
    const autoId = await save(hcp("job_auto", "Warwick", "Washing", ["House Wash"]));
    const draftId = await save(hcp("job_draft", "Warwick", "Window Cleaning", ["Residential"]));
    const exampleId = await save(hcp("seed_example", "Warwick", "Washing", ["Roof Wash"]), "seed");
    const guardId = await save(hcp("job_guards", "Cranston", "Gutter Guard Install", ["Residential"]));
    await save(hcp("job_hidden", "Warwick", "Washing", ["Roof Wash"]));
    const now = new Date().toISOString();
    const db = getDb();
    db.prepare(`UPDATE jobs SET status = 'published', curated = 1, summary = ?, summary_status = 'approved', completed_at = ? WHERE id = ?`).run(
      "Soft washed the asphalt roof until the streaks were gone.",
      "2026-08-15T16:00:00.000Z",
      roofId,
    );
    db.prepare(`UPDATE jobs SET status = 'published', curated = 0 WHERE id = ?`).run(autoId);
    db.prepare(`UPDATE jobs SET status = 'draft', curated = 1 WHERE id = ?`).run(draftId);
    db.prepare(`UPDATE jobs SET status = 'published', curated = 1, source = 'seed' WHERE id = ?`).run(exampleId);
    db.prepare(`UPDATE jobs SET status = 'published', curated = 1, completed_at = ? WHERE id = ?`).run("2026-03-02T15:00:00.000Z", guardId);
    db.prepare(`UPDATE jobs SET status = 'hidden', curated = 1 WHERE hcp_job_id = 'job_hidden'`).run();
    addPhoto({
      jobId: roofId,
      storageKey: "photos/before.jpg",
      role: "before",
      attachmentId: "before",
      width: 800,
      height: 600,
      alt: "Before the roof wash",
      roleConfirmed: true,
    });
    addPhoto({
      jobId: roofId,
      storageKey: "photos/after.jpg",
      role: "after",
      attachmentId: "after",
      width: 1200,
      height: 900,
      alt: "After the roof wash",
      roleConfirmed: true,
      makeCover: true,
    });
    addPhoto({
      jobId: roofId,
      storageKey: "photos/pending.jpg",
      role: "general",
      attachmentId: "pending",
      width: 10,
      height: 10,
      alt: "Still waiting on staff",
      roleConfirmed: false,
    });
    db.prepare(
      `INSERT INTO google_reviews (
        id, google_review_id, source, author_name, author_uri, review_uri, rating, text, owner_reply,
        published_at, match_status, suggested_job_id, job_id, created_at, updated_at
      ) VALUES (?, ?, 'places', ?, '', '', 5, ?, '', ?, 'confirmed', NULL, ?, ?, ?)`,
    ).run("rev_ok", "g_ok", "Jane Smith", "The roof looks even again.", "2026-08-20T12:00:00.000Z", roofId, now, now);
    db.prepare(
      `INSERT INTO google_reviews (
        id, google_review_id, source, author_name, author_uri, review_uri, rating, text, owner_reply,
        published_at, match_status, suggested_job_id, job_id, created_at, updated_at
      ) VALUES (?, ?, 'places', 'Hidden Author', '', '', 1, ?, '', ?, 'suggested', ?, NULL, ?, ?)`,
    ).run("rev_no", "g_no", SECRET_REVIEW, "2026-08-20T12:00:00.000Z", roofId, now, now);
    db.prepare(
      `INSERT INTO reviews (id, job_id, reviewer_name, rating, text, owner_response, source, created_at, updated_at)
       VALUES ('manual', ?, ?, 5, ?, '', 'google', ?, ?)`,
    ).run(roofId, MANUAL_NAME, MANUAL_TEXT, now, now);
  });

  afterAll(() => {
    closeDb();
  });

  it("keeps the project slugs stable and kebab-case", () => {
    expect(PROJECT_SERVICES.map((service) => service.slug)).toEqual([
      "roof-wash",
      "house-wash",
      "siding-wash",
      "pressure-washing",
      "gutter-cleaning",
      "gutter-installation",
      "gutter-guards",
      "window-cleaning",
      "paver-cleaning",
      "paver-sealing",
      "patio-cleaning",
      "christmas-light-installation",
      "christmas-light-takedown",
      "christmas-lights",
      "commercial",
    ]);
    expect(serviceMatches(["Gutter Guard Installation"], "gutter-guards")).toBe(true);
    expect(serviceMatches(["Gutter Guard Installation"], "gutter-guard")).toBe(true);
    expect(serviceMatches(["Roof Wash"], "washing")).toBe(true);
  });

  it("returns only published staff-confirmed stories, with examples behind a flag", () => {
    const projects = listFeaturedProjects({ base: "https://jobs.example" });
    expect(projects.map((project) => project.serviceSlug).sort()).toEqual(["gutter-guards", "roof-wash"]);
    expect(projects.every((project) => project.isExample === false)).toBe(true);
    const withExamples = listFeaturedProjects({ base: "https://jobs.example", includeExamples: true });
    expect(withExamples.some((project) => project.isExample)).toBe(true);
    expect(withExamples.filter((project) => project.serviceSlug === "roof-wash")).toHaveLength(2);
  });

  it("filters by service and town, and shapes a public project", () => {
    const [project] = listFeaturedProjects({ base: "https://jobs.example", service: "roof-wash", town: "warwick", limit: 5 });
    expect(project.serviceSlug).toBe("roof-wash");
    expect(project.serviceLabel).toBe("Roof Wash");
    expect(project.town).toBe("Warwick");
    expect(project.state).toBe("RI");
    expect(project.completedDate).toBe("August 2026");
    expect(project.summary).toContain("asphalt roof");
    expect(project.storyUrl).toBe(`https://jobs.example/jobs/warwick/${project.slug}`);
    expect(project.heroPhoto).toMatchObject({ width: 1200, height: 900, alt: "After the roof wash" });
    expect(project.heroPhoto?.url).toMatch(/^https:\/\/jobs\.example\/api\/media\//);
    expect(project.beforePhoto).toMatchObject({ width: 800, height: 600 });
    expect(project.afterPhoto?.url).toBe(project.heroPhoto?.url);
    expect(project.reviewQuote).toEqual({ text: "The roof looks even again.", rating: 5, authorInitials: "J.S." });
    expect(project.map).not.toBeNull();
    expect(project.map?.lat).not.toBe(EXACT_LAT);
    expect(project.map?.lng).not.toBe(EXACT_LNG);
    const packed = JSON.stringify(project);
    for (const secret of ["18 Bayberry Lane", "secret.person@example.com", "401-555-0148", MANUAL_NAME, MANUAL_TEXT, SECRET_REVIEW, String(EXACT_LAT), String(EXACT_LNG), "pending.jpg"]) {
      expect(packed).not.toContain(secret);
    }
    expect(listFeaturedProjects({ base: "https://jobs.example", service: "gutter-guards" })).toMatchObject([
      { serviceSlug: "gutter-guards", serviceLabel: "Gutter Guards", town: "Cranston", completedDate: "March 2026", reviewQuote: null, isExample: false },
    ]);
    expect(listFeaturedProjects({ base: "https://jobs.example", service: "house-wash" })).toEqual([]);
    expect(listFeaturedProjects({ base: "https://jobs.example", limit: 1 })).toHaveLength(1);
  });

  it("counts published staff-confirmed stories for every hub slug", () => {
    const services = listHubServices();
    expect(services.some((service) => service.slug === "christmas-light-takedown")).toBe(false);
    expect(services).toHaveLength(PROJECT_SERVICES.filter((service) => service.slug !== "christmas-light-takedown").length);
    expect(services.find((service) => service.slug === "roof-wash")).toMatchObject({ label: "Roof Wash", count: 1 });
    expect(services.find((service) => service.slug === "gutter-guards")).toMatchObject({ label: "Gutter Guards", count: 1 });
    expect(services.find((service) => service.slug === "house-wash")?.count).toBe(0);
    expect(listHubServices({ includeExamples: true }).find((service) => service.slug === "roof-wash")?.count).toBe(2);
  });

  it("serves the JSON endpoints with allowlisted CORS and a cache header", async () => {
    const origin = "https://www.downspoutservices.com";
    const req = new Request("https://jobs.example/api/public/featured?service=roof-wash&limit=1", {
      headers: { origin, host: "jobs.example" },
    });
    const response = await getFeatured(req);
    expect(response.headers.get("access-control-allow-origin")).toBe(origin);
    expect(response.headers.get("cache-control")).toBe("public, max-age=60");
    expect(response.headers.get("vary")).toBe("Origin");
    const body = (await response.json()) as { projects: { serviceSlug: string; reviewQuote: { authorInitials: string } }[] };
    expect(body.projects).toHaveLength(1);
    expect(body.projects[0].serviceSlug).toBe("roof-wash");
    expect(body.projects[0].reviewQuote.authorInitials).toBe("J.S.");

    const preview = new Request("https://jobs.example/api/public/services", {
      headers: { origin: "https://downspout-website-preview.onrender.com" },
    });
    const services = await getServices(preview);
    expect(services.headers.get("access-control-allow-origin")).toBe("https://downspout-website-preview.onrender.com");
    const listed = (await services.json()) as { services: { slug: string; count: number }[] };
    expect(listed.services.find((service) => service.slug === "roof-wash")?.count).toBe(1);
    expect(listed.services.some((service) => service.slug === "christmas-light-takedown")).toBe(false);

    const blocked = await getFeatured(new Request("https://jobs.example/api/public/featured", { headers: { origin: "https://evil.example" } }));
    expect(blocked.headers.get("access-control-allow-origin")).toBeNull();
    const preflight = optionsFeatured(new Request("https://jobs.example/api/public/featured", { headers: { origin: "https://downspoutservices.com" } }));
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-origin")).toBe("https://downspoutservices.com");
    expect(preflight.headers.get("cache-control")).toBe("public, max-age=60");
  });
});
