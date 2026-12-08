-- schema.sqlite.sql — SQLite DDL for job-seeker (Node 26 + node:sqlite).
-- Idempotent: CREATE TABLE IF NOT EXISTS — safe on fresh and existing DBs.
-- Usage: applied automatically by scripts/db.js on first run.
--
-- Dialect notes vs schema.sql (Postgres):
--   SERIAL        -> INTEGER PRIMARY KEY AUTOINCREMENT
--   TIMESTAMPTZ   -> TEXT (ISO-8601 UTC, e.g. 2026-12-08T12:34:56.789Z)
--   JSONB         -> TEXT (JSON document; query with json_extract/json_set)
--   BOOLEAN       -> INTEGER (0/1)
--   now()         -> strftime('%Y-%m-%dT%H:%M:%fZ','now')
--   data->'key'   -> json_extract(data,'$.key')  |  data->>'key' -> json_extract(data,'$.key')
--   jsonb_set(...) -> json_set(...)

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  data TEXT DEFAULT '{}',
  UNIQUE (email)
);

CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  platform TEXT,
  company TEXT,
  role TEXT,
  url TEXT,
  status TEXT DEFAULT 'applied',
  applied_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  data TEXT DEFAULT '{}',
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS career_portals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  company TEXT NOT NULL,
  portal_url TEXT,
  ats_platform TEXT,
  status TEXT DEFAULT 'pending',
  username TEXT,
  email TEXT,
  profile_completeness INTEGER DEFAULT 0,
  notes TEXT,
  registered_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  data TEXT DEFAULT '{}',
  FOREIGN KEY (user_id) REFERENCES users(id),
  UNIQUE (user_id, company)
);

CREATE TABLE IF NOT EXISTS company_registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  company TEXT NOT NULL,
  region TEXT,
  careers_url TEXT,
  ats_platform TEXT,
  registration_status TEXT DEFAULT 'pending',
  profile_completed INTEGER DEFAULT 0,
  profile_url TEXT,
  credentials_note TEXT,
  applied_jobs_count INTEGER DEFAULT 0,
  last_visit_at TEXT,
  notes TEXT,
  data TEXT,
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  sector TEXT,
  last_applied_at TEXT,
  login_method TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id),
  UNIQUE (user_id, company)
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER,
  user_id INTEGER,
  channel TEXT,
  direction TEXT,
  sender TEXT,
  subject TEXT,
  body TEXT,
  draft TEXT,
  status TEXT DEFAULT 'pending',
  received_at TEXT,
  sent_at TEXT,
  data TEXT DEFAULT '{}',
  FOREIGN KEY (application_id) REFERENCES applications(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS outreach_contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  handle TEXT,
  platform TEXT NOT NULL,
  platform_url TEXT,
  email TEXT,
  language TEXT DEFAULT 'en',
  category TEXT NOT NULL,
  audience_size TEXT,
  status TEXT DEFAULT 'pending',
  priority TEXT DEFAULT 'normal',
  notes TEXT,
  contacted_at TEXT,
  replied_at TEXT,
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS outreach_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  contact_id INTEGER,
  channel TEXT NOT NULL,
  direction TEXT DEFAULT 'outbound',
  subject TEXT,
  body TEXT,
  status TEXT DEFAULT 'draft',
  sent_at TEXT,
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY (contact_id) REFERENCES outreach_contacts(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS outreach_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  platform TEXT NOT NULL,
  post_type TEXT NOT NULL,
  title TEXT,
  body TEXT,
  url TEXT,
  status TEXT DEFAULT 'draft',
  posted_at TEXT,
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS preferences (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  category TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  confidence REAL DEFAULT 1.0,
  source TEXT DEFAULT 'explicit_statement',
  status TEXT DEFAULT 'active',
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY (user_id) REFERENCES users(id),
  UNIQUE (user_id, category, key)
);
