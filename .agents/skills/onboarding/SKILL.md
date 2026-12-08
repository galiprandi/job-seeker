---
name: onboarding
description: Initial environment setup. Browser, logins, DB, user data, profile, strategy.
trigger: onboarding
---
# Onboarding

## Steps

### Phase 1: Technical setup

1. Verify `node` >= 26 (`node --version`) and `npx`
2. `.gitignore`: `.browser-profile/`, `.env`, `node_modules/`, `*.db`
3. `npm install`
4. **Ask user about browser visibility preference**. Present these options and save the answer to `preferences` before opening any browser:
   - `headless` — Headless always. The agent works without showing the browser. Manual login/2FA remains headed (Gold Rule 5)
   - `headed` — Headed always. The user sees everything the agent does on screen
   - `headed_logins_only` — Headed only for logins/2FA, headless for everything else (default)
   - `ask_each_time` — The agent asks before each browser session whether the user wants to see it or not

   Save the preference:
   ```bash
   node scripts/db.js "INSERT INTO preferences (user_id, category, key, value, confidence, source) VALUES (<user_id>, 'tooling', 'browser_mode', '<chosen_value>', 1.0, 'explicit_statement') ON CONFLICT (user_id, category, key) DO UPDATE SET value = EXCLUDED.value, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')" --write
   ```
   The agent must respect this preference in **all flows** that use the browser. Load it at every pre-flight:
   ```bash
   node scripts/db.js "SELECT value FROM preferences WHERE user_id = <user_id> AND category = 'tooling' AND key = 'browser_mode' AND status = 'active'"
   ```
   If no preference exists, default to `headed_logins_only`.

### Phase 2: Browser and logins

5. Open browser respecting the preference from step 4. For manual login it's always headed (Gold Rule 5). Use the wrapper (see AGENTS.md "Browser session"): `node .agents/skills/browser-automation/scripts/browser.js open <url> --headed`
6. Ask for email. Navigate to provider login (Gmail → accounts.google.com, Outlook → outlook.live.com). Fill email with `fill`, click Next, wait for manual auth + 2FA
7. Validate session: navigate to inbox, confirm URL doesn't redirect to login

### Phase 3: Database setup

8. **Database setup. SQLite, zero config.** The DB is a local file (`jobseeker.db` at repo root) created automatically by `scripts/db.js` on first run — no server, no account, no connection string. Nothing to install or configure. Optionally the user can set `JOBSEEKER_DB=/path/to/custom.db` in `.env` to relocate it.
9. Verify the DB and ask for user's name:
    ```bash
    node scripts/db.js --ping
    ```
10. Insert the user record via the db CLI (`scripts/db.js`). The schema auto-applies on first run:
    ```bash
    node scripts/db.js "INSERT INTO users (name, email, data) VALUES ('<name>', '<email>', '{}') ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name" --write
    ```

### Phase 4: LinkedIn

11. Navigate to linkedin.com/login. Wait for manual auth + 2FA
12. Validate session: navigate to linkedin.com/feed/
13. Save LinkedIn profile URL to `users.data.linkedin_profile` via db CLI:
    ```bash
    node scripts/db.js "UPDATE users SET data = json_set(data, '$.linkedin_profile', json('\"<url>\"')) WHERE id = <user_id>" --write
    ```
14. Collect user info from all logged-in sites (LinkedIn, Gmail/Google): name, photo, phone, email. Save to `users.data` as JSON via db CLI (`json_set`). Useful for aligning profiles on other job platforms
15. Check if profiles need updating (inconsistent data across sites). Report to user
16. Close browser

### Phase 5: Profile (CV-first)

17. **Ask for CV (URL or PDF).** This is the first step of the profile flow (see `profile` skill, Step 1). The agent extracts experience, sector, profile, and infers career stage from the CV.
18. **Run the gap questionnaire** (profile skill, Step 2). The agent generates only the questions the CV doesn't answer, adapted to the inferred career stage. Management questions only if applicable. No hardcoded deal-breakers.
19. **Ask about current situation and expectations** (profile skill, Step 3). Employment status, urgency, salary, work mode, availability for interviews.

### Phase 6: Strategy

20. **Define strategy** (see `strategy` skill). Now that the agent has the full profile (CV + gaps + situation), it proposes a strategy level informed by everything above. Questions are adapted to the user's career stage:
    - If junior/mid: "Are you open to roles above your current level, or only same-level matches?"
    - If senior+ with management: "Would you accept IC roles or only Manager?"
    
    Save to DB:
    ```bash
    # Save level to preferences
    node scripts/db.js "INSERT INTO preferences (user_id, category, key, value, confidence, source) VALUES (<user_id>, 'workflow', 'strategy_level', '<level>', 1.0, 'explicit_statement') ON CONFLICT (user_id, category, key) DO UPDATE SET value = EXCLUDED.value, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')" --write
    # Save detailed parameters to users.data.strategy
    node scripts/db.js "UPDATE users SET data = json_set(data, '$.strategy', json('<json>')) WHERE id = <user_id>" --write
    ```
    The strategy JSON should contain all parameters (see AGENTS.md "Strategy levels" for the schema per level). If the user customizes any parameter, override the default for that level.
    If no strategy is set, default to `selective`.

### Phase 7: Polish suggestion

21. **Suggest aligning CV and LinkedIn profile to the job target.** After the strategy is defined, the agent compares the user's current CV and LinkedIn profile against the defined job target and identifies gaps (missing keywords, misaligned titles, underrepresented skills, weak LinkedIn headline). Present the analysis and offer to run the `polish` skill. If the user accepts, run `polish`. If not, remind them once at the end of onboarding.

### Phase 8: Wrap up

22. **Voice and style capture** (profile skill, voice phase). Infer tone and style from LinkedIn sent messages and Gmail sent emails. Confirm with user. Save to `users.data.style_profile`.
23. **Platform assignment** (profile skill, platforms phase). Cross-reference profile vs `PLATFORMS.md`, assign tiers, save to `users.data.platforms`. Don't ask the user.
24. **Summary.** Present a summary of everything that was set up: browser mode, DB, profile, strategy, polish status, platforms. One line per item.

## Rules

- Full autonomy. Only ask for intervention to: data that can't be inferred, manual login, 2FA
- Email login first, LinkedIn second
- Validate session after each login
- `.env` not tracked (only needed for optional overrides like `JOBSEEKER_DB`)
- Schema auto-applies from `schema.sqlite.sql`; no manual DDL
- JSON for semi-structured data in `users.data` (TEXT column, `json_set`/`json_extract`)
- Single user (repo owner)
- **Browser mode preference is set in step 4 and stored in `preferences` table.** All subsequent flows must load and respect it. Manual login/2FA is always headed regardless of preference (Gold Rule 5)
- **CV is requested before strategy.** The profile (CV analysis + gap questionnaire + situation) informs the strategy questions. Never ask strategy questions before having the CV
- **Polish is suggested at the end of onboarding.** After strategy is defined, the agent proactively suggests aligning the CV and LinkedIn profile to the job target. Never skip this step
- **Questions adapt to career stage.** The agent infers career stage from the CV and adapts strategy questions accordingly. Never ask "IC or Manager?" to a junior
