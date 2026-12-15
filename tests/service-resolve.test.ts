import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "../src/lib/db";
import { lookupSlugRedirect, reresolveJob } from "../src/lib/jobs";
import { parseServiceGuess, resolveServiceRules, titleFromServices } from "../src/lib/service-resolve";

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
    const publishedRow = db.prepare(`SELECT title, slug FROM jobs WHERE id = 'pub1'`).get() as { title: string; slug: string };
    expect(publishedRow.title).toBe("Gutter Cleaning in North Kingstown");
    expect(publishedRow.slug).toBe("pipeline-automation-in-north-kingstown");
  });
});
