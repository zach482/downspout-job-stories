import type { MetadataRoute } from "next";
import { canonicalBase } from "@/lib/http";
import { listSitemapJobs, listTowns } from "@/lib/jobs";
import { ensureReady } from "@/lib/ready";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await ensureReady();
  const base = canonicalBase();
  const towns = listTowns();
  const jobs = listSitemapJobs();
  const now = new Date();
  return [
    { url: base, lastModified: now },
    { url: `${base}/jobs`, lastModified: now },
    ...towns.map((town) => ({ url: `${base}/jobs/${town.slug}`, lastModified: now })),
    ...jobs.map((job) => ({
      url: `${base}/jobs/${job.townSlug}/${job.slug}`,
      lastModified: job.updatedAt ? new Date(job.updatedAt) : now,
    })),
  ];
}
