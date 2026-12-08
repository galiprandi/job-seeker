# Architecture

Key technical decisions for the project. See `ADR.md` in the repository for the full append-only record.

## Architecture

- **Skills in `.agents/skills/`** - one per task. Universal format, not tied to one agent. Reason: portability.
- **Multi-user** - generic onboarding from scratch. Anyone clones, runs onboarding, it works.

## Browser

- **agent-browser** via the `browser.js` wrapper for persistent session (`.browser-profile`). Resolved via node_modules/.bin → global → `npx -y`; no install required. Reason: native CLI, no MCP, token-efficient `@eN` snapshot refs.
- **Headless by default.** Headed only when user intervention is required (manual login, 2FA). Reason: speed and fewer resources.
- **Initial login headed**, rest headless. If captcha detected, switch to headed. Reason: speed when safe, safety when blocked.

## Persistence

- **SQLite** via `node:sqlite` (Node 26+ built-in). Reason: zero setup, zero server, single local file (`jobseeker.db`), works on Win/Linux/Mac with no native deps. Portable: copy the `.db` file to move machines.
- **SQLite over Mongo** — 70% of data is relational (applications↔companies↔messages↔interviews). Native joins. `data` TEXT columns hold JSON for semi-structured CV/style profile (queried with `json_extract`/`json_set`).
- **`.env` not required** — only optional overrides like `JOBSEEKER_DB`. Not tracked. No docker-compose.

## Conventions

- **`npx` over global installs** - mitigate friction. No `npm install -g`.
- **agent-browser** - resolved by the wrapper (`AGENT_BROWSER_BIN` → node_modules/.bin → global → `npx -y`); global install optional.

## Operation

- **On-demand.** User says "apply to X" or "check updates".
- **Language:** the user's, always.
- **2FA:** pause and notify user.
- **Cover letters:** agent LLM + style profile from DB.
- **Rejections/follow-ups:** user decides, remembered in DB.
