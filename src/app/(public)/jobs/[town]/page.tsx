import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ContactActions } from "@/components/contact-actions";
import { JobCard } from "@/components/job-card";
import { JsonLd } from "@/components/json-ld";
import { canonicalBase } from "@/lib/http";
import { listPublicCards, listTowns } from "@/lib/jobs";
import { ensureReady } from "@/lib/ready";
import { phoneE164 } from "@/lib/phone";
import { localBusiness } from "@/lib/schema";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ town: string }> }): Promise<Metadata> {
  await ensureReady();
  const { town: slug } = await params;
  const town = listTowns().find((item) => item.slug === slug);
  if (!town) return { title: "Town" };
  return {
    title: `Exterior services in ${town.name}`,
    description: `Completed Downspout Services jobs in ${town.name}, ${town.state}. Roof washing, gutters, windows, pavers, and holiday lights.`,
    alternates: { canonical: `/jobs/${town.slug}` },
  };
}

export default async function TownPage({ params }: { params: Promise<{ town: string }> }) {
  await ensureReady();
  const { town: slug } = await params;
  const town = listTowns().find((item) => item.slug === slug);
  if (!town) notFound();
  const base = canonicalBase();
  const jobs = listPublicCards({ base, town: slug, limit: 60 });
  const settings = getSettings();

  return (
    <section className="section">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: `Downspout Services in ${town.name}, ${town.state}`,
          about: {
            "@type": "Service",
            name: `Exterior home services in ${town.name}`,
            provider: localBusiness(phoneE164(settings.phone), settings.address),
            areaServed: { "@type": "City", name: town.name, containedInPlace: { "@type": "State", name: town.state } },
          },
          mainEntity: {
            "@type": "ItemList",
            itemListElement: jobs.map((job, index) => ({
              "@type": "ListItem",
              position: index + 1,
              url: job.href,
              name: job.title,
            })),
          },
        }}
      />
      <div className="wrap">
        <p className="crumbs">
          <a href="/jobs">Jobs</a>
          <span>/</span>
          <span>
            {town.name}, {town.state}
          </span>
        </p>
        <h1 className="display" style={{ fontSize: "clamp(2.4rem, 4vw, 3.6rem)", marginBottom: "0.3rem" }}>
          {town.name}, {town.state}
        </h1>
        <p className="intro">
          {town.count} published job{town.count === 1 ? "" : "s"}. Each card shows a neighborhood or town, not a street address.
        </p>
        <ContactActions ctaUrl={settings.ctaUrl} ctaLabel={settings.ctaLabel} phone={settings.phone} town={town.name} />
        <div className="card-grid">
          {jobs.map((job) => (
            <JobCard key={job.id} job={job} />
          ))}
        </div>
      </div>
    </section>
  );
}
