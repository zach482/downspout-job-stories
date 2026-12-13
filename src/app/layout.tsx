import type { Metadata } from "next";
import "@fontsource-variable/outfit";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL || "http://localhost:3000"),
  title: { default: "Recent work across Rhode Island", template: "%s | Downspout Services" },
  description:
    "Completed roof washes, gutter cleanings, window washing, paver sealing, and holiday lighting from Downspout Services across Rhode Island.",
  openGraph: { siteName: "Downspout Services", type: "website" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
