export type BusinessAddress = {
  street: string;
  locality: string;
  region: string;
  postalCode: string;
};

/** Shop address. Not a customer job site, and not derived from GOOGLE_PLACE_ID. */
export const DEFAULT_BUSINESS_ADDRESS: BusinessAddress = {
  street: "2300 Nooseneck Hill Rd",
  locality: "Coventry",
  region: "RI",
  postalCode: "02816",
};

export const COMPANY = {
  name: "Downspout Services",
  phoneDisplay: "(401) 246-7709",
  phoneE164: "+14012467709",
  website: "https://www.downspoutservices.com",
  email: "hello@downspoutservices.com",
  area: "Rhode Island",
  street: DEFAULT_BUSINESS_ADDRESS.street,
  locality: DEFAULT_BUSINESS_ADDRESS.locality,
  region: DEFAULT_BUSINESS_ADDRESS.region,
  postalCode: DEFAULT_BUSINESS_ADDRESS.postalCode,
  description:
    "Exterior home services across Rhode Island — roof and house washing, gutter care, window cleaning, paver sealing, and holiday lighting.",
};

export function businessAddressFromEnv(stored?: Partial<BusinessAddress> | null): BusinessAddress {
  return {
    street: process.env.BUSINESS_STREET?.trim() || stored?.street?.trim() || DEFAULT_BUSINESS_ADDRESS.street,
    locality: process.env.BUSINESS_LOCALITY?.trim() || stored?.locality?.trim() || DEFAULT_BUSINESS_ADDRESS.locality,
    region: process.env.BUSINESS_REGION?.trim() || stored?.region?.trim() || DEFAULT_BUSINESS_ADDRESS.region,
    postalCode: process.env.BUSINESS_POSTAL_CODE?.trim() || stored?.postalCode?.trim() || DEFAULT_BUSINESS_ADDRESS.postalCode,
  };
}

export const ABSOLUTE_MAX_ZOOM = 18;
export const DEFAULT_OFFSET_FEET = 250;
export const MIN_OFFSET_FEET = 200;
export const MAX_OFFSET_FEET = 2500;

export const DEFAULT_ADMIN_PASSWORD = "downspout";
export const DEFAULT_SESSION_SECRET = "dev-only-session-secret-change-me";
export const DEFAULT_PIN_SALT = "dev-only-pin-salt-change-me";

export function appSecret(name: "SESSION_SECRET" | "PIN_SALT"): string {
  const value = process.env[name];
  if (value && value.trim()) return value.trim();
  return name === "SESSION_SECRET" ? DEFAULT_SESSION_SECRET : DEFAULT_PIN_SALT;
}

export function adminPassword(): string {
  const value = process.env.ADMIN_PASSWORD;
  if (value && value.trim()) return value;
  return DEFAULT_ADMIN_PASSWORD;
}

export function usingDefaultSecrets(): { password: boolean; session: boolean; pin: boolean } {
  return {
    password: !process.env.ADMIN_PASSWORD?.trim(),
    session: !process.env.SESSION_SECRET?.trim(),
    pin: !process.env.PIN_SALT?.trim(),
  };
}
