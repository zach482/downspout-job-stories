import { connection } from "next/server";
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
      <Header ctaUrl={settings.ctaUrl} ctaLabel={settings.ctaLabel} />
      <div id="content">{children}</div>
      <Footer />
    </>
  );
}
