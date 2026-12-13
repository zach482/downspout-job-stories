import { COMPANY } from "@/lib/constants";

export function Header({ ctaUrl, ctaLabel }: { ctaUrl: string; ctaLabel: string }) {
  return (
    <header className="site-header">
      <a className="brand" href="/">
        <img src="/brand/mark.svg" alt="" width={40} height={40} />
        <span>
          <strong>Downspout</strong>
          <em>Home Services</em>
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
