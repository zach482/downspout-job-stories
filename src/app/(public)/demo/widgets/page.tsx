import type { Metadata } from "next";
import Script from "next/script";
import { canonicalBase } from "@/lib/http";
import { listPublicCards } from "@/lib/jobs";
import { ensureReady } from "@/lib/ready";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Widget demo",
  robots: { index: false, follow: false },
  description: "Live preview of the Downspout Services Webflow embed widgets.",
};

export default async function WidgetDemoPage() {
  await ensureReady();
  const stories = listPublicCards({ base: canonicalBase(), limit: 8 });
  return (
    <section className="section">
      <div className="wrap">
        <p className="kicker">Webflow embeds</p>
        <h1 className="display" style={{ fontSize: "clamp(2.3rem, 4vw, 3.4rem)", marginTop: 0 }}>
          Widget demo
        </h1>
        <div className="demo-note">
          <p>
            The containers below are empty <code>div</code>s, the same markup you paste into a Webflow Embed.
            <code> /widget/loader.js</code> mounts each one. Styles stay inside a shadow root so they do not fight the
            Webflow stylesheet.
          </p>
        </div>

        <div className="widget-slot">
          <h2>Interactive map</h2>
          <p className="help">
            <code>#ds-job-map</code>
          </p>
          <div id="ds-job-map" />
          <noscript>
            <ul>
              {stories.map((job) => (
                <li key={job.id}>
                  <a href={job.href}>{job.title}</a> — {job.locationLabel}. {job.excerpt}
                </li>
              ))}
            </ul>
          </noscript>
        </div>

        <div className="widget-slot">
          <h2>Jobs near you</h2>
          <p className="help">
            <code>#ds-neighborhood-widget</code>
          </p>
          <div id="ds-neighborhood-widget" />
        </div>

        <div className="widget-slot">
          <h2>Job carousel</h2>
          <p className="help">
            <code>#ds-job-carousel</code>
          </p>
          <div id="ds-job-carousel" />
        </div>

        <div className="widget-slot">
          <h2>Featured projects</h2>
          <p className="help">
            <code>#ds-featured-projects</code> with <code>data-examples="1"</code> so the sample stories show here.
            The marketing site omits that flag and can set <code>data-service</code> and <code>data-limit</code>.
          </p>
          <div id="ds-featured-projects" data-examples="1" data-limit="6" />
        </div>

        <div className="widget-slot">
          <h2>Recent jobs in your town</h2>
          <p className="help">
            <code>#ds-town-feed</code>
          </p>
          <div id="ds-town-feed" data-town="warwick" />
        </div>

        <div className="widget-slot">
          <h2>SEO job list</h2>
          <p className="help">
            <code>#ds-seo-jobs</code>
          </p>
          <div id="ds-seo-jobs" data-service="roof-wash" />
        </div>
      </div>
      <Script src="/widget/loader.js" strategy="afterInteractive" />
    </section>
  );
}
