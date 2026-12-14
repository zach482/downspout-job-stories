import { COMPANY, type BusinessAddress } from "@/lib/constants";
import { phoneContact } from "@/lib/phone";

export function Footer({ phone, address }: { phone: string; address: BusinessAddress }) {
  const contact = phoneContact(phone);
  return (
    <footer className="site-footer">
      <div className="wrap footer-grid">
        <div>
          <h2>Downspout Services</h2>
          <p>
            Exterior crews based in Rhode Island. Roof and house washing, gutters, windows, pavers, and holiday lights.
          </p>
          <p>
            <a href={contact.tel}>{contact.display}</a>
            <br />
            <a href={COMPANY.website}>downspoutservices.com</a>
          </p>
          <p>
            {address.street}
            <br />
            {address.locality}, {address.region} {address.postalCode}
          </p>
        </div>
        <div>
          <strong>On this site</strong>
          <ul>
            <li><a href="/jobs">All published jobs</a></li>
            <li><a href="/jobs?service=roof-wash">Roof washing</a></li>
            <li><a href="/jobs?service=gutter-cleaning">Gutter cleaning</a></li>
            <li><a href="/jobs?service=window-cleaning">Window cleaning</a></li>
            <li><a href="/demo/widgets">Webflow widgets</a></li>
          </ul>
        </div>
        <div>
          <strong>Visit</strong>
          <ul>
            <li><a href={COMPANY.website}>Main website</a></li>
            <li><a href={`${COMPANY.website}/service-areas`}>Service areas</a></li>
            <li><a href="/admin">Staff sign in</a></li>
          </ul>
        </div>
      </div>
      <div className="wrap legal">Map pins are approximate. Street addresses are never shown.</div>
    </footer>
  );
}
