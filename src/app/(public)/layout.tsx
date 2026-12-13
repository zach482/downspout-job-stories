import { connection } from "next/server";
import { COMPANY } from "@/lib/constants";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { ensureReady } from "@/lib/ready";
import { getSettings } from "@/lib/settings";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  await connection();
  await ensureReady();
  const settings = getSettings();
  return (
    <>
      <a className="skip" href="#content">
        Skip to content
      </a>
      <div className="sticky-chrome">
        <div className="utility-bar">
          <div className="wrap">
            <span>Serving RI, CT & MA</span>
            <a href={`tel:${COMPANY.phoneE164}`}>{COMPANY.phoneDisplay}</a>
          </div>
        </div>
        <Header ctaUrl={settings.ctaUrl} ctaLabel={settings.ctaLabel} />
      </div>
      <div id="content">{children}</div>
      <Footer />
    </>
  );
}
