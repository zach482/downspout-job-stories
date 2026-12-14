import { businessAddressFromEnv, type BusinessAddress } from "./constants";
import { DEFAULT_PHONE_DISPLAY, formatPhoneDisplay } from "./phone";
import { clampMaxZoom, clampOffsetFeet } from "./privacy";
import { getDb } from "./db";

export type AppSettings = {
  privacyOffsetFeet: number;
  maxZoom: number;
  autoPublish: boolean;
  ctaUrl: string;
  ctaLabel: string;
  phone: string;
  companyCamEnabled: boolean;
  address: BusinessAddress;
};

export function getSettings(): AppSettings {
  const db = getDb();
  const rows = db.prepare("SELECT key, value FROM settings").all() as { key: string; value: string }[];
  const map = new Map(rows.map((row) => [row.key, row.value]));
  return {
    privacyOffsetFeet: clampOffsetFeet(Number(map.get("privacy_offset_feet") || 500)),
    maxZoom: clampMaxZoom(Number(map.get("max_zoom") || 15)),
    autoPublish: map.get("auto_publish") === "true",
    ctaUrl: map.get("cta_url") || "https://www.downspoutservices.com",
    ctaLabel: map.get("cta_label") || "Get a Free Quote",
    phone: formatPhoneDisplay(map.get("phone") || DEFAULT_PHONE_DISPLAY),
    companyCamEnabled: map.get("companycam_enabled") === "true",
    address: businessAddressFromEnv({
      street: map.get("business_street"),
      locality: map.get("business_locality"),
      region: map.get("business_region"),
      postalCode: map.get("business_postal_code"),
    }),
  };
}

export function updateSettings(input: Partial<AppSettings>): AppSettings {
  const db = getDb();
  const current = getSettings();
  const next: AppSettings = {
    privacyOffsetFeet: clampOffsetFeet(input.privacyOffsetFeet ?? current.privacyOffsetFeet),
    maxZoom: clampMaxZoom(input.maxZoom ?? current.maxZoom),
    autoPublish: input.autoPublish ?? current.autoPublish,
    ctaUrl: (input.ctaUrl ?? current.ctaUrl).trim() || current.ctaUrl,
    ctaLabel: (input.ctaLabel ?? current.ctaLabel).trim() || current.ctaLabel,
    phone: formatPhoneDisplay((input.phone ?? current.phone).trim() || current.phone),
    companyCamEnabled: input.companyCamEnabled ?? current.companyCamEnabled,
    address: businessAddressFromEnv(input.address ?? current.address),
  };
  const upsert = db.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  );
  const tx = db.transaction(() => {
    upsert.run("privacy_offset_feet", String(next.privacyOffsetFeet));
    upsert.run("max_zoom", String(next.maxZoom));
    upsert.run("auto_publish", next.autoPublish ? "true" : "false");
    upsert.run("cta_url", next.ctaUrl);
    upsert.run("cta_label", next.ctaLabel);
    upsert.run("phone", next.phone);
    upsert.run("companycam_enabled", next.companyCamEnabled ? "true" : "false");
    upsert.run("business_street", next.address.street);
    upsert.run("business_locality", next.address.locality);
    upsert.run("business_region", next.address.region);
    upsert.run("business_postal_code", next.address.postalCode);
  });
  tx();
  return next;
}
