import { connection } from "next/server";
import { ContactActions } from "@/components/contact-actions";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { phoneContact } from "@/lib/phone";
import { ensureReady } from "@/lib/ready";
import { getSettings } from "@/lib/settings";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  await connection();
  await ensureReady();
  const settings = getSettings();
  const contact = phoneContact(settings.phone);
  return (
    <>
      <a className="skip" href="#content">
        Skip to content
      </a>
      <div className="sticky-chrome">
        <div className="utility-bar">
          <div className="wrap">
            <span>Serving RI, CT & MA</span>
            <a href={contact.tel}>{contact.display}</a>
          </div>
        </div>
        <Header ctaUrl={settings.ctaUrl} ctaLabel={settings.ctaLabel} phone={settings.phone} />
      </div>
      <div id="content">{children}</div>
      <Footer phone={settings.phone} address={settings.address} />
      <ContactActions ctaUrl={settings.ctaUrl} ctaLabel={settings.ctaLabel} phone={settings.phone} sticky />
    </>
  );
}
