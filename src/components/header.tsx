import { phoneContact } from "@/lib/phone";

export function Header({ ctaUrl, ctaLabel, phone }: { ctaUrl: string; ctaLabel: string; phone: string }) {
  const contact = phoneContact(phone);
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
        <a className="phone" href={contact.tel}>
          {contact.display}
        </a>
        <a className="cta" href={ctaUrl}>
          {ctaLabel}
        </a>
      </nav>
    </header>
  );
}
