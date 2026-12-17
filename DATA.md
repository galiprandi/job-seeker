# DATA.md — Data map

Single source of truth for what data lives where. The agent reads this to know what resources exist without having to discover them by querying.

All access via `scripts/db.js` (see `db` skill). Single user per DB (`user_id` from `USER_ID` env var, defaults to 1).

## Tables

### `users`

Single row. Structured columns + `data` JSON for semi-structured profile info.

| Column | Type | Purpose |
|---|---|---|
| `id` | INTEGER PK | Always 1 (single user) |
| `name` | TEXT | User's full name |
| `email` | TEXT | User's email (unique) |
| `data` | JSON | All semi-structured data (see below) |

#### `users.data` JSON keys

| Key | Type | What it holds | Written by | Read by |
|---|---|---|---|---|
| `profile` | object | CV extraction: name, title, summary, skills, experience, education, languages, projects, github, blog, cv_url, cv_path | `profile` | `apply`, `targets`, `news`, `daily`, `send-email.js` (cv_path) |
| `job_preferences` | object | 30 questionnaire answers with Must/Strong/Nice weights: role_types, seniority, location, modalities, salary, equity, stack, ai_focus, ai_role_type, deal_breakers, industries_preferred, industries_avoid, etc. | `profile` | `apply`, `targets`, `news`, `daily` |
| `form_answers` | object | Standard answers for Easy Apply and other job forms: `python_experience`, `ai_experience`, `openai_experience`, `english_level`, `spanish_level`, `location`, `current_company`, `linkedin_url`, `blog_url`, `salary_usd`, `salary_usd_max`, `salary_cop`, `notice_period`, `availability_date`, `genai_tools`, `aws_experience`, `english_comfort`, `diversity_accessibility`, `diversity_gender`, `diversity_ethnicity`, `disability`, `sponsorship`, `relative_at_company`, `consent_future_jobs`, `seniority`. Missing keys = field skipped (Gold Rule 5c) | `onboarding`, `apply` (auto-save when user answers new question) | `apply` flow (via browser-automation `linkedin-easy-apply.js` --profile) |
| `style_profile` | object | Communication style: tone, language, length, greeting, closing, emojis, bullet_lists, characteristics, samples, preferences_confirmed | `profile` | `news` (drafting replies), all flows (language) |
| `platforms` | object | Platform tier assignment (output of analysis, not user input): `tier_1`, `tier_2`, `tier_3`, `discarded`. Each tier is an array of `{name, reason}` | `profile` | `radar`, `apply`, `news` |
| `target_companies` | object | Curated target companies by region: `latam`, `argentina`, etc. Each is an array of `{name, url, sector}` | `profile` or manual | `targets` (company list), `apply` (priority targets) |
| `cv_path` | string | Absolute path to CV PDF on local machine | `onboarding`, `polish` (updates with generated PDF), or manual | `targets` (upload to career sites), `apply`, `send-email.js` |
| `photo_path` | string | Absolute path to profile photo on local machine | `onboarding` or manual | `targets` (upload to career sites) |
| `strategy` | object | Job search strategy parameters: `level`, `apply_batch_size`, `targets_batch_size`, `daily_frequency`, `match_threshold`, `follow_up_days`, `relax_must_haves`, `cold_outreach`, `sources_active`. See AGENTS.md "Strategy levels" | `onboarding` (step 4b), `strategy` flow, `memory` (auto-update) | All flows (pre-flight) |
| `linkedin_profile` | string | LinkedIn profile URL | `onboarding` | `apply`, `targets`, `news`, `polish` |
| `last_review_at` | string (ISO) | Timestamp of last `news` run. Used to filter emails since last review | `news` | `news`, `daily` |
| `linkedin_snapshot` | object | Current LinkedIn profile state at last audit: headline, about, experience[], skills[], education[], open_to_work, languages[], certifications[] | `polish` | `polish` (compare before/after), `news` (context) |
| `linkedin_polish_log` | array | Audit trail of LinkedIn changes applied: `[{section, before, after, applied_at}]` | `polish` | `polish` (re-audit) |
| `cv_markdown` | string | Optimized CV in Markdown format (intermediate, used to generate PDF) | `polish` | `apply`, `targets` (future tailoring), `polish` (iteration) |

Access:
```bash
node scripts/db.js "SELECT json_extract(data,'$.<key>') AS <key> FROM users WHERE id = <user_id>"
node scripts/db.js "UPDATE users SET data = json_set(data, '$.<key>', json('<json>')) WHERE id = <user_id>" --write
```

### `applications`

Every job application registered.

| Column | Type | Purpose |
|---|---|---|
| `id` | INTEGER PK | |
| `user_id` | INTEGER FK → users | Always 1 |
| `platform` | TEXT | e.g. `linkedin`, `torre`, `builtin` |
| `company` | TEXT | Company name |
| `role` | TEXT | Job title |
| `url` | TEXT | Job posting URL (used for dedup) |
| `status` | TEXT | Pipeline stage (canonical, see below). Active: `discovered`, `contacted`, `applied`, `in_review`, `screening`, `interview`, `offer`, `hired`. Closed: `rejected`, `withdrawn`, `skipped` |
| `applied_at` | TEXT | Default: current UTC ISO timestamp |
| `data` | JSON | Match reason, method (easy_apply), location, questions_answered count, `stage_history` (audit trail of moves via `pipeline.js --move`), `requirements` (per-requirement met/partial/gap scoring from `job-matching` skill) |

Access:
```bash
node scripts/db.js "SELECT * FROM applications WHERE user_id = <user_id> ORDER BY applied_at DESC"
node scripts/db.js "SELECT company, role, url FROM applications WHERE user_id = <user_id>"  # dedup check (company+role normalized, see `job-matching` skill)
node scripts/db.js "SELECT max(applied_at) AS last_application FROM applications WHERE user_id = <user_id>"  # daily decision
node scripts/db.js "INSERT INTO applications (user_id, platform, company, role, url, status, data) VALUES (<user_id>, '<platform>', '<company>', '<role>', '<url>', 'applied', '<json>')" --write
```

Written by: `apply`, `targets`. Read by: `apply` (dedup), `targets` (dedup), `news` (status updates), `daily` (last application date).

### `company_registrations`

Tracks registration and application status per target company. Enables resumability for the `targets` flow.

| Column | Type | Purpose |
|---|---|---|
| `id` | INTEGER PK | |
| `user_id` | INTEGER FK → users | Always 1 |
| `company` | TEXT | Company name (unique per user) |
| `region` | TEXT | `latam` or `argentina` |
| `sector` | TEXT | Industry sector |
| `careers_url` | TEXT | Direct URL to careers page |
| `ats_platform` | TEXT | Detected ATS: `Greenhouse`, `Lever`, `Ashby`, `Workday`, `SmartRecruiters`, `Teamtailor`, `Eightfold`, `SuccessFactors`, `Workable`, `Phenom`, `Attrax`, `Gupy`, `Custom`, `Unknown` |
| `registration_status` | TEXT | `pending`, `registered`, `no_fit`, `manual_login_needed`, `manual_apply_needed`, `alert_only` (radar sets up alerts without full registration) |
| `profile_completed` | INTEGER (0/1) | Whether profile was fully filled |
| `profile_url` | TEXT | URL to user's profile on the platform (if available) |
| `login_method` | TEXT | `google`, `linkedin`, `email` |
| `applied_jobs_count` | INTEGER | How many jobs applied to via this flow |
| `last_visit_at` | TEXT | Last time the careers page was visited |
| `last_applied_at` | TEXT | Last time an application was submitted |
| `notes` | TEXT | Free-form notes (ATS details, role observations, no_fit reasons) |
| `data` | JSON | Credentials (if email login), extra metadata |
| `created_at` | TEXT | Default: current UTC ISO timestamp |
| `updated_at` | TEXT | Default: current UTC ISO timestamp |
| | | UNIQUE(user_id, company) |

Access:
```bash
node scripts/db.js "SELECT id, company, region, registration_status, ats_platform, profile_completed, applied_jobs_count, notes FROM company_registrations WHERE user_id = <user_id> ORDER BY registration_status, region, company"
node scripts/db.js "SELECT * FROM company_registrations WHERE user_id = <user_id> AND registration_status = 'pending' ORDER BY region, company"
node scripts/db.js "UPDATE company_registrations SET registration_status = 'registered', profile_completed = true, ats_platform = '<ats>', login_method = '<method>', last_visit_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = <id>" --write
node scripts/db.js "UPDATE company_registrations SET applied_jobs_count = applied_jobs_count + <N>, last_applied_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = <id>" --write
```

Written by: `targets`. Read by: `targets` (resumability), `daily` (can check if targets flow needs running).

### `messages`

Recruiter and contact messages, with drafts and send tracking.

| Column | Type | Purpose |
|---|---|---|
| `id` | INTEGER PK | |
| `application_id` | INTEGER FK → applications (nullable) | Linked application if any |
| `user_id` | INTEGER FK → users | Always 1 |
| `channel` | TEXT | `gmail`, `linkedin`, `platform` |
| `direction` | TEXT | `inbound`, `outbound` |
| `sender` | TEXT | Sender name/email |
| `subject` | TEXT | Message subject |
| `body` | TEXT | Message body |
| `draft` | TEXT | Draft prepared by agent (pre-approval) |
| `status` | TEXT | `pending`, `approved`, `sent`, `ignored`, `draft` |
| `received_at` | TEXT | When inbound message arrived |
| `sent_at` | TEXT | When outbound message was sent |
| `data` | JSON | Extra metadata |

Access:
```bash
node scripts/db.js "SELECT * FROM messages WHERE user_id = <user_id> AND status = 'draft' ORDER BY received_at DESC"
node scripts/db.js "INSERT INTO messages (user_id, channel, direction, sender, subject, body, draft, status, received_at) VALUES (<user_id>, '<channel>', '<direction>', '<sender>', '<subject>', '<body>', '<draft>', 'draft', strftime('%Y-%m-%dT%H:%M:%fZ','now'))" --write
node scripts/db.js "UPDATE messages SET status = 'sent', sent_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = <id>" --write
```

Written by: `news`. Read by: `news`, `daily`.

### `preferences`

Autonomous preference storage. Populated by the `memory` skill from conversation signals.

| Column | Type | Purpose |
|---|---|---|
| `id` | INTEGER PK | |
| `user_id` | INTEGER FK → users | Always 1 |
| `category` | TEXT | `job_search`, `communication`, `compensation`, `tooling`, `workflow` |
| `key` | TEXT | e.g. `avoid_industries`, `reply_language`, `salary_min` |
| `value` | TEXT | e.g. `crypto,gambling`, `spanish`, `5000` |
| `confidence` | REAL | 1.0 explicit, 0.7 inferred, 0.5 auto-summarized |
| `source` | TEXT | `explicit_statement`, `inferred`, `correction` |
| `status` | TEXT | `active`, `superseded` |
| `created_at` | TEXT | Default: current UTC ISO timestamp |
| `updated_at` | TEXT | Default: current UTC ISO timestamp |
| | | UNIQUE(user_id, category, key) |

Access:
```bash
node scripts/db.js "SELECT category, key, value, confidence, source FROM preferences WHERE user_id = <user_id> AND status = 'active' ORDER BY category, key"
node scripts/db.js "INSERT INTO preferences (user_id, category, key, value, confidence, source) VALUES (<user_id>, '<category>', '<key>', '<value>', <confidence>, '<source>') ON CONFLICT (user_id, category, key) DO UPDATE SET value = EXCLUDED.value, confidence = EXCLUDED.confidence, source = EXCLUDED.source, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')" --write
```

Written by: `memory` (cross-cutting), `onboarding` (sets `tooling.browser_mode`). Read by: every flow at pre-flight.

#### Known preference keys

| Category | Key | Values | Set by | Purpose |
|---|---|---|---|---|
| `tooling` | `browser_mode` | `headless`, `headed`, `headed_logins_only`, `ask_each_time` | `onboarding` (step 4), `memory` (if user changes it later) | Controls browser visibility across all flows. Default: `headed_logins_only`. Manual login/2FA is always headed (Gold Rule 5) |
| `workflow` | `strategy_level` | `passive`, `selective`, `active`, `aggressive` | `onboarding` (step 4b), `strategy` flow, `memory` (auto-detect) | Controls job search aggressiveness. Detailed params in `users.data.strategy`. Default: `selective`. See AGENTS.md "Strategy levels" |

## Data ownership by flow

| Flow | Writes | Reads |
|---|---|---|
| `onboarding` | `users` (row + `data.linkedin_profile` + `data` collected info), `preferences` (`tooling.browser_mode`, `workflow.strategy_level`), `users.data.strategy` | — |
| `profile` | `users.data.profile`, `users.data.job_preferences`, `users.data.style_profile`, `users.data.platforms`, `users.data.target_companies` | `users.data` (validate before overwrite) |
| `strategy` | `preferences` (`workflow.strategy_level`), `users.data.strategy` | `preferences` (current level), `users.data.strategy` (current params) |
| `radar` | `users.data.platforms` (alert status), `PLATFORMS.md`, `company_registrations` (`alert_only` for big tech career sites) | `users.data.platforms`, `PLATFORMS.md`, `preferences` |
| `targets` | `company_registrations`, `applications` | `users.data.profile`, `users.data.job_preferences`, `users.data.target_companies`, `users.data.cv_path`, `users.data.photo_path`, `company_registrations` (resumability), `applications` (dedup), `preferences` |
| `news` | `messages`, `applications` (status updates), `users.data.last_review_at` | `applications`, `users.data.style_profile`, `users.data.profile`, `preferences` |
| `apply` | `applications` | `users.data.profile`, `users.data.job_preferences`, `users.data.target_companies`, `applications` (dedup), `preferences` |
| `daily` | (delegates to `news` + `apply`/`targets`) | `applications` (max applied_at), `company_registrations` (pending count), `preferences` |
| `memory` | `preferences` | `preferences` (injection at every pre-flight) |
| `interview-coach` | (read-only prep pack) | `users.data.profile`, `applications` (role/company context), `users.data.job_preferences` |

## File-based data (not in DB)

| File | What it holds | Written by | Read by |
|---|---|---|---|
| `PLATFORMS.md` | Platform catalog (35 platforms) + alert tracking table (which platforms have alerts configured) | `radar` (alert tracking section), manual | `radar`, `profile` (platform tiering), `apply` |
| `AGENTS.md` | Operational rules, flow map, this data map reference | manual | agent (every session) |
| `ADR.md` | Architecture decisions (append-only) | manual | agent (when needed) |
| `agent-browser.json` | agent-browser config: `namespace`, `profile` (`.browser-profile`), `headed`, output limits. Auto-created by the wrapper on first run | wrapper `browser.js` (first run) | `agent-browser` (auto-loaded via `AGENT_BROWSER_CONFIG`) |

## Scripts

| Script | Purpose | Used by |
|---|---|---|
| `scripts/db.js` | Safe SQLite CLI. Reads local `jobseeker.db` (`$JOBSEEKER_DB` override), JSON output, read-only by default (`--write` for writes) | All flows (see `db` skill) |
| `.agents/skills/browser-automation/scripts/browser.js` | Browser wrapper. Guarantees `.browser-profile` isolation and repo-scoped daemon namespace. All flows that need to open/navigate/close the browser must use this instead of `agent-browser open` directly. Non-wrapper commands go through `exec` (eval, snapshot, click, fill, press, ...) with `--session <name>` for parallel work | All flows that use the browser (see AGENTS.md "Browser isolation") |
| `scripts/pipeline.js` | Kanban board CLI. Prints pipeline grouped by stage, supports `--move`, `--funnel`, `--card`, `--stage`, `--company`, `--closed`. Built on `node:sqlite`. Canonical stages in the `db` skill | `daily` (overview), user (manual tracking), agent (status updates via `--move`) |
