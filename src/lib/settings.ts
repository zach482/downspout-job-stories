import { clampMaxZoom, clampOffsetFeet } from "./privacy";
import { getDb } from "./db";

export type AppSettings = {
  privacyOffsetFeet: number;
  maxZoom: number;
  autoPublish: boolean;
  ctaUrl: string;
  ctaLabel: string;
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
    ctaLabel: map.get("cta_label") || "Get a Free Estimate",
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
  });
  tx();
  return next;
}
