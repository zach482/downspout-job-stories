import { COMPANY } from "./constants";

export function localBusiness() {
  return {
    "@type": ["HomeAndConstructionBusiness", "LocalBusiness"],
    name: COMPANY.name,
    url: COMPANY.website,
    telephone: COMPANY.phoneE164,
    image: COMPANY.website,
    areaServed: { "@type": "State", name: "Rhode Island" },
    address: {
      "@type": "PostalAddress",
      addressLocality: COMPANY.locality,
      addressRegion: COMPANY.region,
      addressCountry: "US",
    },
  };
}
