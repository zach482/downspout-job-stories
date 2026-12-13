import type { MetadataRoute } from "next";
import { canonicalBase } from "@/lib/http";
import { listSitemapJobs, listTowns } from "@/lib/jobs";
import { getDb } from "@/lib/db";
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
    ...jobs.map((job) => {
      const photos = getDb()
        .prepare(
          `SELECT photos.id FROM photos JOIN jobs ON jobs.id = photos.job_id WHERE jobs.slug = ? AND jobs.town_slug = ? ORDER BY photos.sort_order`,
        )
        .all(job.slug, job.townSlug) as { id: string }[];
      return {
        url: `${base}/jobs/${job.townSlug}/${job.slug}`,
        lastModified: job.updatedAt ? new Date(job.updatedAt) : now,
        images: photos.map((photo) => `${base}/api/media/${photo.id}`),
      };
    }),
  ];
}
