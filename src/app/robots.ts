import type { MetadataRoute } from "next";
import { canonicalBase } from "@/lib/http";

export default function robots(): MetadataRoute.Robots {
  const base = canonicalBase();
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/api/"] },
    sitemap: `${base}/sitemap.xml`,
  };
}
