# LinkedIn helper scripts

Portable Node scripts for LinkedIn automation. They are plain Node CLIs (no
dependencies) that drive the browser through the `browser-automation` skill's
`browser.js` wrapper.

## Contract

- **Run from the consuming repo root** (the directory that contains
  `agent-browser.json` and `.agents/skills/browser-automation/`). The scripts
  resolve `browser.js` from `process.cwd()` first, then fall back to the skills
  repo layout. Running them from inside this skills repo creates a stray
  `agent-browser.json` and targets the wrong browser namespace — always set cwd
  to the consumer repo, or export `BROWSER_JS=/abs/path/to/browser.js`.
- **Session**: pass `--session <name>` to match the browser session opened by
  the caller. Default is `default`.
- **Profile data**: scripts that need candidate data take `--profile <file.json>`
  containing a JSON profile object (`{education, experience, ...}`). A
  `users.data`-style export with a top-level `profile` key is also accepted.
  Never hardcode personal data in these scripts.

## Scripts

| Script | Kind | Purpose |
|---|---|---|
| `linkedin-invite.js` | CLI | Send connection requests (bare or from search) |
| `linkedin-send.js` | CLI | Send LinkedIn messages (reply in thread or new) |
| `linkedin-search.js` | CLI | Search feed posts by keyword, extract authors/contacts |
| `linkedin-warm-sourcing.js` | CLI | Find recruiters/alumni/ex-colleagues at a company (`--profile`) |
| `linkedin-easy-apply.js` | CLI | Search jobs + Easy Apply flow (`--profile`, optional `--db`) |
| `linkedin-inbox.js` | eval snippet | Fetch conversations via Voyager API — run with `browser.js exec eval -b` |
| `linkedin-upload.js` | eval snippet | Register an attachment upload via Voyager — edit `FILE_NAME`/`FILE_SIZE` first |

## Typical flow

```bash
# from the consuming repo root
node .agents/skills/browser-automation/scripts/browser.js open "https://www.linkedin.com" --session daily
node /path/to/skills/browser-automation/sites/linkedin_com/scripts/linkedin-warm-sourcing.js \
  --company "Acme" --profile ./profile.json --session daily --json
```
