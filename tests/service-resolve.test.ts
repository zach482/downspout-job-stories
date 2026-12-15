import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "../src/lib/db";
import { listFeaturedProjects, listSitemapJobs, lookupSlugRedirect, reresolveJob } from "../src/lib/jobs";
import { parseServiceGuess, resolveServiceRules, titleFromServices } from "../src/lib/service-resolve";
import { primaryService } from "../src/lib/services";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-services-"));

describe("canonical service titles", () => {
  beforeAll(() => {
    process.env.DATA_DIR = dir;
    process.env.DISABLE_AUTO_SEED = "1";
    delete process.env.XAI_API_KEY;
    closeDb();
  });

  afterAll(() => closeDb());

  it("ignores equipment and maps gutter, lights, and exterior-service summaries", () => {
    const pipeline = resolveServiceRules([
      "Pipeline Automation",
      "Boom Lift",
      "The crew flushed the gutters and reset the downspouts.",
    ]);
    expect(pipeline.slugs).toContain("gutter-cleaning");
    expect(pipeline.slugs).not.toContain("pressure-washing");
    expect(titleFromServices(pipeline.slugs, "North Kingstown")).toBe("Gutter Cleaning in North Kingstown");

    const lift = resolveServiceRules(["Boom Lift", "lift rental"]);
    expect(lift.slugs.filter((slug) => slug !== "commercial")).toEqual([]);
    expect(titleFromServices(lift.slugs, "Groton")).toBe("Project in Groton");

    const exterior = resolveServiceRules(["Exterior service", "Cleaned the gutters along the porch."]);
    expect(exterior.slugs).toEqual(["gutter-cleaning"]);

    const lights = resolveServiceRules(["C9 holiday lights on the eaves"]);
    expect(lights.slugs).toContain("christmas-light-installation");
    expect(titleFromServices(["gutter-cleaning", "gutter-guards"], "Warwick")).toBe("Gutter Cleaning & Guards in Warwick");
  });

  it("keeps the title lead as the primary service and ignores summary-only extras", () => {
    const groton = resolveServiceRules({
      jobType: "Exterior service",
      lineItems: ["Boom Lift", "lift rental"],
      summary: "Hung C9 lights along the roof and around the windows.",
    });
    expect(groton.slugs).toEqual(["christmas-light-installation"]);
    expect(titleFromServices(groton.slugs, "Groton")).toBe("Christmas Light Installation in Groton");

    const kingstown = resolveServiceRules({
      jobType: "Christmas Light Install",
      lineItems: ["Boom Lift", "Roof Wash"],
      summary: "Lights on the roof, plus the windows looked bright.",
    });
    expect(kingstown.slugs).toEqual(["christmas-light-installation", "roof-wash"]);
    expect(titleFromServices(kingstown.slugs, "North Kingstown")).toBe(
      "Christmas Light Installation & Roof Wash in North Kingstown",
    );
    expect(primaryService(["Christmas Light Installation", "Roof Wash", "Window Cleaning"])).toBe(
      "Christmas Light Installation",
    );
  });

  it("rejects a Grok slug that is not in the hub list", () => {
    expect(parseServiceGuess('{"slug":"Pipeline Automation","confidence":0.9}')).toBeNull();
    expect(parseServiceGuess('{"slug":"gutter-cleaning","confidence":0.8}')).toEqual({
      slug: "gutter-cleaning",
      confidence: 0.8,
    });
  });

  it("rewrites a draft slug and keeps a published URL", async () => {
    const now = new Date().toISOString();
    const db = getDb();
    db.prepare(
      `INSERT INTO jobs (id, hcp_job_id, title, description, summary, town, town_slug, state, zip, slug, status, hcp_job_type, hcp_tags, line_items, service_labels, created_at, updated_at)
       VALUES ('draft1', 'h1', 'Boom Lift in Groton', '', 'Cleaned the gutters.', 'Groton', 'groton', 'CT', '06340', 'boom-lift-in-groton', 'draft', 'Boom Lift', '[]', '[]', '["Boom Lift"]', ?, ?)`,
    ).run(now, now);
    db.prepare(
      `INSERT INTO jobs (id, hcp_job_id, title, description, summary, town, town_slug, state, zip, slug, status, hcp_job_type, hcp_tags, line_items, service_labels, created_at, updated_at)
       VALUES ('pub1', 'h2', 'Pipeline Automation in North Kingstown', '', 'Flushed the gutters.', 'North Kingstown', 'north-kingstown', 'RI', '02852', 'pipeline-automation-in-north-kingstown', 'published', 'Pipeline Automation', '[]', '[]', '["Pipeline Automation"]', ?, ?)`,
    ).run(now, now);

    const draft = await reresolveJob("draft1", { grok: false });
    expect(draft.updated).toBe(true);
    const draftRow = db.prepare(`SELECT title, slug, service_labels FROM jobs WHERE id = 'draft1'`).get() as {
      title: string;
      slug: string;
      service_labels: string;
    };
    expect(draftRow.title).toBe("Gutter Cleaning in Groton");
    expect(draftRow.slug).not.toBe("boom-lift-in-groton");
    expect(draftRow.service_labels).toContain("Gutter Cleaning");
    expect(lookupSlugRedirect("groton", "boom-lift-in-groton")).toBe(draftRow.slug);

    const published = await reresolveJob("pub1", { grok: false });
    expect(published.updated).toBe(true);
    const publishedRow = db.prepare(`SELECT title, slug, service_labels FROM jobs WHERE id = 'pub1'`).get() as {
      title: string;
      slug: string;
      service_labels: string;
    };
    expect(publishedRow.title).toBe("Gutter Cleaning in North Kingstown");
    expect(publishedRow.slug).toBe("gutter-cleaning-in-north-kingstown");
    expect(publishedRow.service_labels).toContain("Gutter Cleaning");
    expect(lookupSlugRedirect("north-kingstown", "pipeline-automation-in-north-kingstown")).toBe(publishedRow.slug);
    expect(listSitemapJobs().some((job) => job.slug === "pipeline-automation-in-north-kingstown")).toBe(false);
    expect(listSitemapJobs().some((job) => job.slug === publishedRow.slug)).toBe(true);
  });

  it("drops false roof and window labels, and leaves a clean published slug in place", async () => {
    const now = new Date().toISOString();
    const db = getDb();
    db.prepare(
      `INSERT INTO jobs (id, hcp_job_id, title, description, summary, town, town_slug, state, zip, slug, status, curated, hcp_job_type, hcp_tags, line_items, service_labels, created_at, updated_at)
       VALUES ('groton1', 'h3', 'Christmas Light Installation in Groton', '', 'Hung C9 lights along the roof and around the windows.', 'Groton', 'groton', 'CT', '06340', 'boom-lift-in-groton', 'published', 1, 'Exterior service', '[]', ?, ?, ?, ?)`,
    ).run(JSON.stringify(["Boom Lift"]), JSON.stringify(["Roof Wash", "Window Cleaning", "Christmas Light Installation"]), now, now);
    db.prepare(
      `INSERT INTO jobs (id, hcp_job_id, title, description, summary, town, town_slug, state, zip, slug, status, curated, hcp_job_type, hcp_tags, line_items, service_labels, created_at, updated_at)
       VALUES ('johnston1', 'h4', 'Roof Wash in Johnston', '', 'Holiday lights on the eaves.', 'Johnston', 'johnston', 'RI', '02919', 'christmas-light-installation-in-johnston', 'published', 1, 'Christmas Light Install', '[]', '[]', ?, ?, ?)`,
    ).run(JSON.stringify(["Roof Wash", "Window Cleaning"]), now, now);

    await reresolveJob("groton1", { grok: false });
    await reresolveJob("johnston1", { grok: false });

    const groton = db.prepare(`SELECT title, slug, service_labels FROM jobs WHERE id = 'groton1'`).get() as {
      title: string;
      slug: string;
      service_labels: string;
    };
    expect(groton.title).toBe("Christmas Light Installation in Groton");
    expect(JSON.parse(groton.service_labels)).toEqual(["Christmas Light Installation"]);
    expect(groton.slug).toBe("christmas-light-installation-in-groton");
    expect(lookupSlugRedirect("groton", "boom-lift-in-groton")).toBe(groton.slug);

    const johnston = db.prepare(`SELECT title, slug, service_labels FROM jobs WHERE id = 'johnston1'`).get() as {
      title: string;
      slug: string;
      service_labels: string;
    };
    expect(johnston.title).toBe("Christmas Light Installation in Johnston");
    expect(JSON.parse(johnston.service_labels)).toEqual(["Christmas Light Installation"]);
    expect(johnston.slug).toBe("christmas-light-installation-in-johnston");

    const featured = listFeaturedProjects({ base: "https://jobs.example" });
    expect(featured.find((project) => project.town === "Groton")).toMatchObject({
      serviceSlug: "christmas-light-installation",
      serviceLabel: "Christmas Light Installation",
      title: "Christmas Light Installation in Groton",
      storyUrl: "https://jobs.example/jobs/groton/christmas-light-installation-in-groton",
    });
    expect(featured.find((project) => project.town === "Johnston")?.serviceSlug).toBe("christmas-light-installation");
  });
});
