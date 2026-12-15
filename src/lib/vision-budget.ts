import { getDb } from "./db";

/** Hard ceiling for every xAI call after the PR #9 deploy. */
export const XAI_SPEND_CAP_USD = 20;
const SPEND_KEY = "xai_spend_usd";
const SEEDED_KEY = "xai_spend_seeded";

/**
 * Production logs from 2026-12-15 11:13 UTC (PR #9 deploy) through 11:53 UTC:
 * pin-preview running total $0.2533, plus story vision and cleanup estimates $0.2816.
 * Rounded up so in-flight calls are not missed.
 */
export const XAI_SPEND_SEED_USD = 0.55;

let capLogged = false;

function readSetting(key: string): string {
  const row = getDb().prepare(`SELECT value FROM settings WHERE key = ?`).get(key) as { value: string } | undefined;
  return row?.value || "";
}

function writeSetting(key: string, value: string): void {
  getDb()
    .prepare(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
    .run(key, value);
}

function roundUsd(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function ensureSeeded(): void {
  if (readSetting(SEEDED_KEY) === "1") return;
  if (!readSetting(SPEND_KEY)) writeSetting(SPEND_KEY, String(XAI_SPEND_SEED_USD));
  writeSetting(SEEDED_KEY, "1");
}

export function visionSpendUsd(): number {
  ensureSeeded();
  const value = Number(readSetting(SPEND_KEY) || 0);
  return Number.isFinite(value) ? value : 0;
}

function logCapOnce(spent: number): void {
  if (capLogged) return;
  capLogged = true;
  console.log(
    `xAI budget reached $${spent.toFixed(2)} of $${XAI_SPEND_CAP_USD.toFixed(2)}. Vision calls are skipped; pin sync continues without images.`,
  );
}

/** True when this call would stay within the persisted cap. */
export function visionCallAllowed(estimateUsd: number): boolean {
  const spent = visionSpendUsd();
  const estimate = Number.isFinite(estimateUsd) ? Math.max(0, estimateUsd) : 0;
  if (spent >= XAI_SPEND_CAP_USD || spent + estimate > XAI_SPEND_CAP_USD) {
    logCapOnce(spent);
    return false;
  }
  return true;
}

export function chargeVisionUsd(amount: number): number {
  const spent = visionSpendUsd();
  const next = roundUsd(spent + Math.max(0, amount));
  writeSetting(SPEND_KEY, String(next));
  if (next >= XAI_SPEND_CAP_USD) logCapOnce(next);
  return next;
}
