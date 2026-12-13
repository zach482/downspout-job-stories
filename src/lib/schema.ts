import { COMPANY } from "./constants";

export function localBusiness(telephone = COMPANY.phoneE164) {
  return {
    "@type": ["HomeAndConstructionBusiness", "LocalBusiness"],
    name: COMPANY.name,
    url: COMPANY.website,
    telephone,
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
