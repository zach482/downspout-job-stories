import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { ContactActions } from "@/components/contact-actions";
import { Gallery } from "@/components/gallery";
import { JobCard } from "@/components/job-card";
import { JobPinMap } from "@/components/job-pin-map";
import { JsonLd } from "@/components/json-ld";
import { canonicalBase } from "@/lib/http";
import { getPublishedJob, getPublishedPin, lookupSlugRedirect, relatedJobs } from "@/lib/jobs";
import { phoneE164 } from "@/lib/phone";
import { localBusiness } from "@/lib/schema";
import { ensureReady } from "@/lib/ready";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ town: string; job: string }>;
}): Promise<Metadata> {
  await ensureReady();
  const { town, job: jobSlug } = await params;
  const story = getPublishedJob(town, jobSlug, canonicalBase());
  if (!story) {
    const target = lookupSlugRedirect(town, jobSlug);
    if (target) permanentRedirect(`/jobs/${town}/${target}`);
    return { title: "Job" };
  }
  const canonical = `/jobs/${story.townSlug}/${story.slug}`;
  return {
    title: story.title,
    description: story.excerpt,
    alternates: { canonical },
    openGraph: { title: story.title, description: story.excerpt, url: story.href },
  };
}

export default async function JobPage({ params }: { params: Promise<{ town: string; job: string }> }) {
  await ensureReady();
  const { town, job: jobSlug } = await params;
  const base = canonicalBase();
  const story = getPublishedJob(town, jobSlug, base);
  if (!story) {
    const target = lookupSlugRedirect(town, jobSlug);
    if (target) permanentRedirect(`/jobs/${town}/${target}`);
    notFound();
  }
  const pin = getPublishedPin(town, jobSlug);
  const settings = getSettings();
  const related = relatedJobs(story.townSlug, story.id, base, 3);
  const realReviews = story.reviews.filter((review) => review.realGoogle);
  const reviews = realReviews.map((review) => ({
    "@type": "Review",
    author: { "@type": "Person", name: review.reviewerName, url: review.authorUrl || undefined },
    datePublished: undefined,
    reviewRating: { "@type": "Rating", ratingValue: String(review.rating), bestRating: "5" },
    reviewBody: review.text,
    publisher: { "@type": "Organization", name: "Google" },
  }));
  const aggregate =
    realReviews.length > 0
      ? {
          "@type": "AggregateRating",
          ratingValue: String(
            Math.round((realReviews.reduce((sum, review) => sum + review.rating, 0) / realReviews.length) * 10) / 10,
          ),
          reviewCount: String(realReviews.length),
          bestRating: "5",
        }
      : undefined;

  return (
    <section className="section">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Jobs", item: `${base}/jobs` },
            { "@type": "ListItem", position: 2, name: story.town, item: `${base}/jobs/${story.townSlug}` },
            { "@type": "ListItem", position: 3, name: story.title, item: story.href },
          ],
        }}
      />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Service",
          name: story.title,
          serviceType: story.serviceLabels[0] || "Exterior home service",
          description: story.description,
          provider: localBusiness(phoneE164(settings.phone), settings.address),
          areaServed: {
            "@type": "City",
            name: story.town,
            address: {
              "@type": "PostalAddress",
              addressLocality: story.town,
              addressRegion: story.state,
              postalCode: story.zip,
              addressCountry: "US",
            },
          },
          image: story.photos.map((photo) => photo.url),
          review: reviews.length ? reviews : undefined,
          aggregateRating: aggregate,
        }}
      />
      <div className="wrap">
        <p className="crumbs">
          <a href="/jobs">Jobs</a>
          <span>/</span>
          <a href={`/jobs/${story.townSlug}`}>{story.town}</a>
          <span>/</span>
          <span>{story.title}</span>
        </p>
        <div className="story-layout">
          <article className="story">
            <div className="label-row">
              {story.serviceLabels.map((label) => (
                <span className="chip" key={label}>
                  {label}
                </span>
              ))}
            </div>
            <h1>{story.title}</h1>
            <p className="meta">
              {story.locationLabel}
              {story.completedLabel ? ` · ${story.completedLabel}` : ""}
              {story.rating ? ` · ${story.rating} star review` : ""}
            </p>
            <Gallery photos={story.photos} compareMode={story.compareMode} />
            <p style={{ fontSize: "1.05rem" }}>{story.description}</p>
            {story.reviews.map((review) => (
              <blockquote className="review" key={review.reviewerName + review.text.slice(0, 12)}>
                <div className="stars">{"★".repeat(review.rating)}</div>
                <p>{review.text}</p>
                <div className="meta">
                  {review.authorUrl ? <a href={review.authorUrl}>{review.reviewerName}</a> : review.reviewerName}
                  {" · "}
                  {review.realGoogle && review.reviewUrl ? <a href={review.reviewUrl}>Google</a> : review.source === "facebook" ? "Facebook" : review.source === "google" ? "Google" : "Review"}
                </div>
                {review.ownerResponse ? (
                  <div className="response">
                    <strong>Response from Downspout</strong>
                    <p>{review.ownerResponse}</p>
                  </div>
                ) : null}
              </blockquote>
            ))}
          </article>
          <aside>
            {pin ? <JobPinMap lat={pin.lat} lng={pin.lng} maxZoom={settings.maxZoom} label={story.locationLabel} /> : (
              <div className="side-card">
                <strong>{story.locationLabel}</strong>
                <p className="help">This story is published without a map pin.</p>
              </div>
            )}
            <div className="side-card">
              <strong>Want this at your place?</strong>
              <p className="help">Tell us the town and the service. Estimates are free.</p>
              <ContactActions
                ctaUrl={settings.ctaUrl}
                ctaLabel={settings.ctaLabel}
                phone={settings.phone}
                town={story.town}
              />
            </div>
          </aside>
        </div>
        {related.length ? (
          <>
            <h2 style={{ marginTop: "2.4rem" }}>More in {story.town}</h2>
            <div className="card-grid">
              {related.map((job) => (
                <JobCard key={job.id} job={job} />
              ))}
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
