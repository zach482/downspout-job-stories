import { COMPANY, type BusinessAddress } from "./constants";

export function localBusiness(
  telephone = COMPANY.phoneE164,
  address: BusinessAddress = {
    street: COMPANY.street,
    locality: COMPANY.locality,
    region: COMPANY.region,
    postalCode: COMPANY.postalCode,
  },
) {
  return {
    "@type": ["HomeAndConstructionBusiness", "LocalBusiness"],
    name: COMPANY.name,
    url: COMPANY.website,
    telephone,
    image: COMPANY.website,
    areaServed: { "@type": "State", name: "Rhode Island" },
    address: {
      "@type": "PostalAddress",
      streetAddress: address.street,
      addressLocality: address.locality,
      addressRegion: address.region,
      postalCode: address.postalCode,
      addressCountry: "US",
    },
  };
}
