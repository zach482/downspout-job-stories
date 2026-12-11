import { COMPANY } from "@/lib/constants";

export function Header({ ctaUrl, ctaLabel }: { ctaUrl: string; ctaLabel: string }) {
  return (
    <header className="site-header">
      <a className="brand" href="/">
        <span className="mark" aria-hidden="true" />
        <span>
          <strong>Downspout</strong>
          <em>Services</em>
        </span>
      </a>
      <nav aria-label="Primary">
        <a href="/jobs">Work</a>
        <a href="/#towns">Towns</a>
        <a href="/demo/widgets">Widgets</a>
        <a className="phone" href={`tel:${COMPANY.phoneE164}`}>
          {COMPANY.phoneDisplay}
        </a>
        <a className="cta" href={ctaUrl}>
          {ctaLabel}
        </a>
      </nav>
    </header>
  );
}
