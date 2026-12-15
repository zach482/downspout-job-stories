import fs from "fs";
import path from "path";
import Database from "better-sqlite3";
import { DEFAULT_BUSINESS_ADDRESS } from "./constants";

let singleton: { db: Database.Database; file: string } | null = null;

export function dataDir(): string {
  return path.resolve(process.env.DATA_DIR || path.join(process.cwd(), "data"));
}

export function uploadsDir(): string {
  return path.join(dataDir(), "uploads");
}

export function dbFile(): string {
  return path.join(dataDir(), "app.db");
}

export function getDb(): Database.Database {
  const file = dbFile();
  if (singleton?.file === file) return singleton.db;
  if (singleton) {
    singleton.db.close();
    singleton = null;
  }
  fs.mkdirSync(dataDir(), { recursive: true });
  fs.mkdirSync(uploadsDir(), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  migrate(db);
  singleton = { db, file };
  return db;
}

export function closeDb(): void {
  if (singleton) {
    singleton.db.close();
    singleton = null;
  }
}

function migrate(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      hcp_job_id TEXT UNIQUE,
      address_fingerprint TEXT,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      completed_at TEXT,
      town TEXT NOT NULL,
      town_slug TEXT NOT NULL,
      neighborhood TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL,
      zip TEXT NOT NULL,
      exact_lat REAL,
      exact_lng REAL,
      pin_mode TEXT NOT NULL DEFAULT 'offset',
      status TEXT NOT NULL DEFAULT 'draft',
      is_showcase INTEGER NOT NULL DEFAULT 0,
      service_labels TEXT NOT NULL DEFAULT '[]',
      hcp_job_type TEXT,
      hcp_tags TEXT NOT NULL DEFAULT '[]',
      slug TEXT NOT NULL UNIQUE,
      curated INTEGER NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'hcp',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS photos (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      storage_key TEXT NOT NULL,
      is_cover INTEGER NOT NULL DEFAULT 0,
      role TEXT NOT NULL DEFAULT 'general',
      sort_order INTEGER NOT NULL DEFAULT 0,
      hcp_attachment_id TEXT,
      width INTEGER,
      height INTEGER,
      alt TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      reviewer_name TEXT NOT NULL,
      rating INTEGER NOT NULL,
      text TEXT NOT NULL,
      owner_response TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'google',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sync_runs (
      id TEXT PRIMARY KEY,
      started_at TEXT NOT NULL,
      finished_at TEXT,
      status TEXT NOT NULL,
      trigger TEXT NOT NULL,
      jobs_seen INTEGER NOT NULL DEFAULT 0,
      jobs_upserted INTEGER NOT NULL DEFAULT 0,
      photos_saved INTEGER NOT NULL DEFAULT 0,
      error TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
    CREATE INDEX IF NOT EXISTS idx_jobs_town ON jobs(town_slug, status);
    CREATE INDEX IF NOT EXISTS idx_jobs_fingerprint ON jobs(address_fingerprint);
    CREATE INDEX IF NOT EXISTS idx_photos_job ON photos(job_id, sort_order);
    CREATE INDEX IF NOT EXISTS idx_photos_hcp ON photos(hcp_attachment_id);
  `);

  const defaults: Record<string, string> = {
    privacy_offset_feet: "250",
    max_zoom: "18",
    auto_publish: "false",
    cta_url: "https://www.downspoutservices.com",
    cta_label: "Get a Free Quote",
    phone: "(401) 246-7709",
    companycam_enabled: "false",
    business_street: DEFAULT_BUSINESS_ADDRESS.street,
    business_locality: DEFAULT_BUSINESS_ADDRESS.locality,
    business_region: DEFAULT_BUSINESS_ADDRESS.region,
    business_postal_code: DEFAULT_BUSINESS_ADDRESS.postalCode,
  };
  const insert = db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)");
  const tx = db.transaction(() => {
    for (const [key, value] of Object.entries(defaults)) insert.run(key, value);
  });
  tx();
  db.prepare(`UPDATE settings SET value = 'Get a Free Quote' WHERE key = 'cta_label' AND value = 'Get a Free Estimate'`).run();
  db.prepare(`UPDATE settings SET value = ? WHERE key = 'business_street' AND lower(value) = '785 nooseneck hill rd'`).run(
    DEFAULT_BUSINESS_ADDRESS.street,
  );
  db.prepare(`UPDATE settings SET value = ? WHERE key = 'business_locality' AND value = 'West Greenwich'`).run(
    DEFAULT_BUSINESS_ADDRESS.locality,
  );
  db.prepare(
    `UPDATE settings SET value = ? WHERE key = 'business_postal_code' AND value = '02817' AND EXISTS (
      SELECT 1 FROM settings WHERE key = 'business_locality' AND value = ?
    )`,
  ).run(DEFAULT_BUSINESS_ADDRESS.postalCode, DEFAULT_BUSINESS_ADDRESS.locality);
  db.prepare(`UPDATE settings SET value = '250' WHERE key = 'privacy_offset_feet' AND value = '500'`).run();
  db.prepare(`UPDATE settings SET value = '18' WHERE key = 'max_zoom' AND value = '15'`).run();
  ensureColumn(db, "jobs", "customer_initials", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "jobs", "customer_name_hash", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "jobs", "summary", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "jobs", "summary_status", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "jobs", "compare_mode", "TEXT NOT NULL DEFAULT 'slider'");
  ensureColumn(db, "jobs", "line_items", "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, "photos", "content_hash", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "photos", "captured_at", "TEXT");
  ensureColumn(db, "photos", "suggested_role", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "photos", "suggestion_reason", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "photos", "role_confirmed", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn(db, "photos", "hidden", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn(db, "photos", "review_flag", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "photos", "vision_label", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "photos", "vision_boxes", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "photos", "asset_kind", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "photos", "needs_redownload", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn(db, "jobs", "service_override", "INTEGER NOT NULL DEFAULT 0");
  db.exec(`
    CREATE TABLE IF NOT EXISTS slug_redirects (
      town_slug TEXT NOT NULL,
      slug TEXT NOT NULL,
      target_slug TEXT NOT NULL,
      PRIMARY KEY (town_slug, slug)
    );

    CREATE TABLE IF NOT EXISTS job_pins (
      pin_key TEXT PRIMARY KEY,
      completed_month TEXT NOT NULL,
      town TEXT NOT NULL,
      town_slug TEXT NOT NULL,
      state TEXT NOT NULL,
      zip TEXT NOT NULL DEFAULT '',
      services TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_job_pins_town ON job_pins(state, town_slug);

    CREATE TABLE IF NOT EXISTS town_geocodes (
      town_slug TEXT NOT NULL,
      state TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      PRIMARY KEY (town_slug, state)
    );

    CREATE TABLE IF NOT EXISTS address_geocodes (
      address_hash TEXT PRIMARY KEY,
      lat REAL NOT NULL,
      lng REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hcp_line_cache (
      hcp_job_id TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      lines TEXT NOT NULL,
      PRIMARY KEY (hcp_job_id, updated_at)
    );
  `);
  ensureColumn(db, "job_pins", "lat", "REAL");
  ensureColumn(db, "job_pins", "lng", "REAL");
  ensureColumn(db, "job_pins", "service", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "job_pins", "preview_key", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "job_pins", "hcp_job_id", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "job_pins", "preview_status", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "jobs", "pair_before_id", "TEXT");
  ensureColumn(db, "jobs", "pair_after_id", "TEXT");
  ensureColumn(db, "jobs", "pair_hero_id", "TEXT");
  ensureColumn(db, "jobs", "pair_confidence", "REAL");
  ensureColumn(db, "jobs", "pair_reason", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "jobs", "vision_status", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "jobs", "vision_model", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "jobs", "vision_cost_usd", "REAL");
  ensureColumn(db, "jobs", "vision_error", "TEXT NOT NULL DEFAULT ''");
  db.exec(`
    CREATE TABLE IF NOT EXISTS vision_runs (
      id TEXT PRIMARY KEY,
      started_at TEXT NOT NULL,
      finished_at TEXT,
      status TEXT NOT NULL,
      jobs_seen INTEGER NOT NULL DEFAULT 0,
      jobs_paired INTEGER NOT NULL DEFAULT 0,
      photos_seen INTEGER NOT NULL DEFAULT 0,
      estimated_cost_usd REAL NOT NULL DEFAULT 0,
      error TEXT
    );
  `);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_photos_hash ON photos(job_id, content_hash);`);
  db.prepare(
    `UPDATE photos SET role_confirmed = 1
     WHERE role_confirmed = 0 AND job_id IN (SELECT id FROM jobs WHERE source = 'seed' OR hcp_job_id LIKE 'seed_%')`,
  ).run();
  db.prepare(
    `UPDATE photos SET suggested_role = role, suggestion_reason = 'Example photo'
     WHERE suggested_role = '' AND role IN ('before', 'after')
       AND job_id IN (SELECT id FROM jobs WHERE source = 'seed' OR hcp_job_id LIKE 'seed_%')`,
  ).run();
  db.exec(`
    CREATE TABLE IF NOT EXISTS google_reviews (
      id TEXT PRIMARY KEY,
      google_review_id TEXT NOT NULL UNIQUE,
      source TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_uri TEXT NOT NULL DEFAULT '',
      review_uri TEXT NOT NULL DEFAULT '',
      rating INTEGER NOT NULL,
      text TEXT NOT NULL,
      owner_reply TEXT NOT NULL DEFAULT '',
      published_at TEXT,
      match_status TEXT NOT NULL DEFAULT 'unmatched',
      suggested_job_id TEXT,
      job_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_google_reviews_job ON google_reviews(job_id);
    CREATE INDEX IF NOT EXISTS idx_google_reviews_status ON google_reviews(match_status);
  `);
}

function ensureColumn(db: Database.Database, table: string, column: string, definition: string): void {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!columns.some((item) => item.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}
