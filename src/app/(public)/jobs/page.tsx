import type { Metadata } from "next";
import { JobCard } from "@/components/job-card";
import { JsonLd } from "@/components/json-ld";
import { canonicalBase } from "@/lib/http";
import { listPublicCards, listTowns, publishedServices } from "@/lib/jobs";
import { ensureReady } from "@/lib/ready";
import { serviceSlug } from "@/lib/services";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Completed jobs",
  description: "Browse completed Downspout Services jobs by Rhode Island town and service.",
};

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<{ service?: string; town?: string }>;
}) {
  await ensureReady();
  const params = await searchParams;
  const base = canonicalBase();
  const jobs = listPublicCards({ base, service: params.service, town: params.town, limit: 60 });
  const towns = listTowns();
  const services = publishedServices();
  const active = params.service ? serviceSlug(params.service) : "";

  return (
    <section className="section">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "Completed jobs by Downspout Services",
          mainEntity: {
            "@type": "ItemList",
            itemListElement: towns.map((town, index) => ({
              "@type": "ListItem",
              position: index + 1,
              name: town.name,
              url: `${base}/jobs/${town.slug}`,
            })),
          },
        }}
      />
      <div className="wrap">
        <p className="kicker">Portfolio</p>
        <h1 className="display" style={{ fontSize: "clamp(2.4rem, 4vw, 3.6rem)", margin: "0 0 0.4rem" }}>
          Jobs across Rhode Island
        </h1>
        <p className="intro">Filter by service or open a town. Locations are shown as neighborhood or town, state, and ZIP.</p>
        <div className="filters">
          <a className={active ? "" : "active"} href="/jobs">
            All services
          </a>
          {services.map((service) => (
            <a key={service.slug} className={active === service.slug ? "active" : ""} href={`/jobs?service=${service.slug}`}>
              {service.label}
            </a>
          ))}
        </div>
        <div className="card-grid">
          {jobs.map((job) => (
            <JobCard key={job.id} job={job} />
          ))}
        </div>
        {jobs.length === 0 ? <p>No published jobs match that filter yet.</p> : null}
      </div>
    </section>
  );
}
