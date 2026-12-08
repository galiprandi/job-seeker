---
name: db
description: Safe SQLite CLI. Reads the local jobseeker.db file, runs SQL, prints JSON. Read-only by default.
trigger: db
---
# db — SQLite CLI for agents

`scripts/db.js` is the single entry point to the database. Use it instead of inline `node:sqlite` scripts.

## Why

- DB is a local SQLite file (`jobseeker.db` at repo root, or `$JOBSEEKER_DB`). Zero setup, zero server, works on Win/Linux/Mac with Node 26+ (`node:sqlite` built-in, no dependencies).
- Schema auto-applies on first run (`schema.sqlite.sql`). No manual DDL needed.
- Read-only by default. Writes require explicit `--write`. Prevents accidental destructive SQL.
- JSON output. Easy to parse, token-efficient.
- `data` TEXT columns holding JSON are auto-parsed in output — select them directly (`SELECT data FROM ...`) and read keys in the result, or use `json_extract(data,'$.key')` in SQL.

## Commands

```bash
# Read (default, JSON array out)
node scripts/db.js "SELECT * FROM users WHERE id = <user_id>"
node scripts/db.js "SELECT json_extract(data,'$.profile') AS profile FROM users WHERE id = <user_id>"

# Write (requires --write)
node scripts/db.js "INSERT INTO applications (user_id, platform, company, role, url, status, data) VALUES (<user_id>, 'linkedin', 'Acme', 'Eng Manager', 'https://...', 'applied', '{}')" --write
node scripts/db.js "UPDATE users SET data = json_set(data, '$.linkedin_profile', json('\"https://...\"')) WHERE id = <user_id>" --write

# Introspection
node scripts/db.js --tables
node scripts/db.js --schema applications
node scripts/db.js --ping
```

## Rules

- **Always use this CLI** for DB access. Never write inline `node:sqlite` scripts in skills.
- **Read-only by default.** A statement that does not start with `SELECT/VALUES/EXPLAIN/DESCRIBE` is refused without `--write`.
- **Output is JSON.** SELECTs print `[{...}, ...]`. Writes print `{rowCount, command, lastInsertRowid}`.
- **Parametrize when needed** by interpolating safely into the SQL string. This CLI has no parameter binding for CLI args; for user-supplied strings, escape single quotes (`'` -> `''`).
- **JSON access (SQLite dialect):** `json_extract(data,'$.key')` for reads. For updates use `json_set(data,'$.key', json('<value>'))` — the `json()` wrapper is REQUIRED, otherwise the value is stored as an escaped string, not JSON. Plain strings also go through `json()` with quotes: `json('"text"')`. Timestamps: `strftime('%Y-%m-%dT%H:%M:%fZ','now')`. Case-insensitive match: `LIKE` (SQLite LIKE is ASCII case-insensitive). Params in scripts using `lib/db.js` directly: `?` not `$1`.

## Schema reference

Tables are created by `schema.sqlite.sql` (auto-applied). Discover with `--tables` and `--schema <table>`. Known tables:

- `users` — single row (repo owner). `data` TEXT holds `profile`, `job_preferences`, `style_profile`, `platforms`, `linkedin_profile`.
- `applications` — `user_id, platform, company, role, url, status, applied_at, data`.
- `messages` — recruiter / contact messages.
- `company_registrations` — target-company career-site registrations and status.
- `preferences` — learned user preferences (`category, key, value, confidence, source, status`).
- `career_portals`, `outreach_contacts`, `outreach_messages`, `outreach_posts` — outreach pipeline tables.

### `applications` table

**Columns:** `id, user_id, platform, company, role, url, status, applied_at, data`

**Platforms used:**
- `linkedin` = Easy Apply jobs
- `linkedin_invite` = connection requests
- `email` = direct emails to recruiters
- `teamtailor` = applications via Teamtailor (with LinkedIn auth, email verification, Connect)
- `humand` = applications via Humand.co
- `<company>_career_site`, etc. = specific career sites

**Status values (pipeline stages, canonical):**

Active stages (left to right in the kanban):
- `discovered` = found but no action taken
- `contacted` = invite/email sent, no formal application
- `applied` = application submitted
- `in_review` = company reviewing, no response
- `screening` = screening call scheduled/done
- `interview` = technical interview in progress
- `offer` = offer received, negotiating
- `hired` = accepted, starting

Closed stages (shown with `--closed`):
- `rejected` = company rejected
- `withdrawn` = user withdrew
- `skipped` = decided not to apply / not a fit

**`data` TEXT:** include `source`, `match` (high/medium/low), `location`, `tech` array, `stage_history` array (audit trail of status changes), and any relevant metadata.

## Helper library

`lib/browser-helpers.js` provides atomic helpers that prevent session death between browser calls:

```js
const {
  goto, evalJS, evalJSON, clickByText,
  waitFor, waitForSelector, waitForText,
  snapshotReliable, dismissModals,
  dbQuery, dbWrite,
  // Atomic helpers (prevent session death between calls)
  openAndEval, openAndEvalJSON,
  gotoAndEval, gotoAndEvalJSON,
} = require('./lib/browser-helpers');
```

**Atomic helpers** chain `open/goto + eval` in a single shell command to prevent session death between calls:

```js
// Open browser + extract in one call (no session death risk)
const jobs = openAndEvalJSON(
  'https://www.linkedin.com/jobs/search/?keywords=...',
  `(function(){ ... return JSON.stringify(...); })()`,
  { session: 'my-session', headed: true }
);

// Navigate + extract in one call (browser already open)
const emails = gotoAndEvalJSON(
  'https://mail.google.com/mail/u/0/#all',
  `(function(){ ... return JSON.stringify(...); })()`,
  { session: 'my-session' }
);
```

## Dependencies

- Depends on `onboarding` (DB file must exist; it is auto-created on first `db.js` run).
- Consumed by every flow that reads or writes DB: `profile`, `apply`, `news`, `daily`.
