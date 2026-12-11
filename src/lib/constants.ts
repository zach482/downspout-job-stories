export const COMPANY = {
  name: "Downspout Services",
  phoneDisplay: "(401) 246-7709",
  phoneE164: "+14012467709",
  website: "https://www.downspoutservices.com",
  email: "hello@downspoutservices.com",
  area: "Rhode Island",
  locality: "West Greenwich",
  region: "RI",
  description:
    "Exterior home services across Rhode Island — roof and house washing, gutter care, window cleaning, paver sealing, and holiday lighting.",
};

export const ABSOLUTE_MAX_ZOOM = 15;
export const DEFAULT_OFFSET_FEET = 500;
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
