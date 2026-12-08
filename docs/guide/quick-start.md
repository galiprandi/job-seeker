# Quick Start

::: tip No coding experience needed
If you use an AI coding agent like **[Claude Code](https://claude.com/product/claude-code)**, **[Codex](https://openai.com/codex)**, or **[Antigravity](https://antigravity.google/)** (download one if you don't have it yet, all have free options) and aren't sure how to get started, copy and paste this prompt into your agent:

```text
Clone the repository https://github.com/<your-username>/job-seeker, run npm install, then read AGENTS.md and .agents/skills/onboarding/SKILL.md and run the onboarding flow. Walk me through each step and ask for anything you need (LinkedIn/Gmail logins, etc.).
```

The agent will clone the repo, install dependencies, and start onboarding, which sets up your browser, database, and profile. You'll only be asked to log into LinkedIn and Gmail manually. The database is created automatically.
:::

Prefer to do it yourself? Follow the steps below.

## 1. Clone and install

```bash
git clone https://github.com/<your-username>/job-seeker.git
cd job-seeker
npm install
```

## 2. Verify Node and the database

Requires Node.js 26+ (built-in `node:sqlite`). The database is a local `jobseeker.db` file created automatically on first run — no setup needed. Optionally create `.env` to relocate it:

```
JOBSEEKER_DB=/path/to/custom.db
```

## 3. Run onboarding

Open your coding agent (Devin, Claude, Cursor, opencode) in the repo and say:

> "run the onboarding skill"

The agent will:
1. Open a headed browser for you to log into Gmail and LinkedIn
2. Create the local SQLite database file automatically
3. Save your profile URL and basic info to the DB
4. Ask about your browser mode preference (headless, headed, or headed for logins only)
5. Ask about your job search strategy level (passive, selective, active, aggressive)
6. Ask about your interview availability preferences

## 4. Set up your profile

After onboarding, say:

> "profile"

The agent will ask for your CV, LinkedIn profile, and run a 30-question profiling questionnaire. Your answers get Must/Strong/Nice weights that the agent uses to filter jobs.

## 5. Start applying

```bash
# Apply to 5 jobs via LinkedIn Easy Apply
"apply to 5 jobs"

# Check for recruiter updates
"news"

# Run the full daily routine
"daily"
```

## Next steps

- [How It Works](/guide/how-it-works) - understand the full flow cycle
- [Flows](/guide/flows) - explore all 9 flows
- [Strategy Levels](/guide/strategy) - configure your search aggressiveness
- [Platforms](/reference/platforms) - browse the 35-platform catalog
