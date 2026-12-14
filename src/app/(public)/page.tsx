import { JobCard } from "@/components/job-card";
import { JsonLd } from "@/components/json-ld";
import { COMPANY } from "@/lib/constants";
import { canonicalBase } from "@/lib/http";
import { listPublicCards, listTowns, statusCounts } from "@/lib/jobs";
import { bootDisk } from "@/lib/disk";
import { ensureReady } from "@/lib/ready";
import { phoneE164 } from "@/lib/phone";
import { localBusiness } from "@/lib/schema";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const disk = await bootDisk();
  if (disk !== "ready") {
    return <p>Freeing disk space.</p>;
  }
  await ensureReady();
  const base = canonicalBase();
  const settings = getSettings();
  const featured = listPublicCards({ base, limit: 6, showcaseOnly: true });
  const towns = listTowns();
  const counts = statusCounts();
  const lead = featured[0];

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          ...localBusiness(phoneE164(settings.phone), settings.address),
          description: COMPANY.description,
        }}
      />
      <section className="hero">
        <div className="wrap hero-grid">
          <div>
            <p className="kicker">Downspout Services · Rhode Island</p>
            <h1>Recent work across Rhode Island.</h1>
            <p className="lead">
              Roof and house washing, gutter cleaning, windows, paver sealing, and holiday lights — finished jobs from
              crews who work these towns every week.
            </p>
            <div className="hero-actions">
              <a className="cta" href={settings.ctaUrl}>
                {settings.ctaLabel}
              </a>
              <a className="cta quiet" href="/jobs">
                Browse every town
              </a>
            </div>
            <div className="stats">
              <div>
                <b>{counts.published}</b>
                <span>published jobs</span>
              </div>
              <div>
                <b>{towns.length}</b>
                <span>towns on the map</span>
              </div>
              <div>
                <b>{settings.phone}</b>
                <span>a real person in Rhode Island</span>
              </div>
            </div>
          </div>
          {lead ? (
            <a className="hero-card" href={`/jobs/${lead.townSlug}/${lead.slug}`}>
              {lead.coverUrl ? <img src={lead.coverUrl} alt={lead.coverAlt} /> : null}
              <div>
                <span className="chip">{lead.serviceLabels[0]}</span>
                <strong>{lead.title}</strong>
                <div>{lead.locationLabel}</div>
              </div>
            </a>
          ) : null}
        </div>
      </section>
      <section className="section">
        <div className="wrap">
          <h2>Featured jobs</h2>
          <p className="intro">A few recent projects. Every public pin is shifted off the property so a street address never appears.</p>
          <div className="card-grid">
            {featured.map((job) => (
              <JobCard key={job.id} job={job} />
            ))}
          </div>
        </div>
      </section>
      <section className="section" id="towns">
        <div className="wrap">
          <h2>Towns we have published</h2>
          <p className="intro">Open a town to see the jobs, reviews, and approximate map pins from that area.</p>
          <div className="town-grid">
            {towns.map((town) => (
              <a key={town.slug} href={`/jobs/${town.slug}`}>
                <strong>{town.name}</strong>
                <span>
                  {town.count} job{town.count === 1 ? "" : "s"}
                </span>
              </a>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
