#!/usr/bin/env node
/**
 * browser.js — Safe browser wrapper for agents (agent-browser backend).
 *
 * Guarantees repo-scoped isolation: the Chrome profile (.browser-profile)
 * and the daemon namespace always resolve to the consuming repo's root,
 * so multiple agents on the same machine never share a browser session.
 * Auto-injects site guides when navigating to a documented site.
 *
 * Run in-place from the skill directory. Do NOT copy to the consuming repo.
 *
 * Requires: agent-browser installed globally (`npm i -g agent-browser`),
 * system Chrome, and --no-sandbox on AppArmor-restricted Ubuntu.
 *
 * Usage:
 *   node .agents/skills/browser-automation/scripts/browser.js open <url> [--headed|--headless]
 *   node .agents/skills/browser-automation/scripts/browser.js goto <url> [--tab <name>]
 *   node .agents/skills/browser-automation/scripts/browser.js tab-new <url> --name <name>
 *   node .agents/skills/browser-automation/scripts/browser.js tab-close <name|id>
 *   node .agents/skills/browser-automation/scripts/browser.js exec <cmd> [args...] [--tab <name>]
 *   node .agents/skills/browser-automation/scripts/browser.js wait-dom [--timeout <ms>]
 *   node .agents/skills/browser-automation/scripts/browser.js close | close-all
 *   node .agents/skills/browser-automation/scripts/browser.js save-state <path> | load-state <path>
 *   node .agents/skills/browser-automation/scripts/browser.js status
 *   node .agents/skills/browser-automation/scripts/browser.js doctor
 *   node .agents/skills/browser-automation/scripts/browser.js guides
 *   node .agents/skills/browser-automation/scripts/browser.js contribute
 *   node .agents/skills/browser-automation/scripts/browser.js -h|--help
 *
 * Environment:
 *   BROWSER_DEBUG=1        Verbose logging to stderr.
 *   AGENT_BROWSER_*        Passed through (overrides wrapper defaults).
 */
'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const REPO_ROOT = process.cwd();
const PROFILE_DIR = path.join(REPO_ROOT, '.browser-profile');
const CONFIG_PATH = path.join(REPO_ROOT, 'agent-browser.json');
const SITES_DIR = path.join(__dirname, '..', 'sites');
const CONFIG_TEMPLATE = path.join(__dirname, 'agent-browser.template.json');
const UPDATE_CACHE_PATH = path.join(os.homedir(), '.browser-automation', 'update-check.json');
const DEBUG = process.env.BROWSER_DEBUG === '1';
const UPDATE_CHECK_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000; // weekly

// Binary resolution: AGENT_BROWSER_BIN > repo-local node_modules > global PATH > npx.
// Global install (npm i -g agent-browser) is optional — it only saves the npx
// lookup per call; the npm package ships the same prebuilt Rust binary.
let _abBin = null;
function abBin() {
  if (_abBin) return _abBin;
  if (process.env.AGENT_BROWSER_BIN) return (_abBin = [process.env.AGENT_BROWSER_BIN]);
  const local = path.join(REPO_ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'agent-browser.cmd' : 'agent-browser');
  if (fs.existsSync(local)) return (_abBin = [local]);
  const probe = spawnSync('agent-browser', ['--version'], { encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'pipe'] });
  if (!probe.error) return (_abBin = ['agent-browser']);
  _abBin = process.platform === 'win32' ? ['cmd.exe', '/d', '/s', '/c', 'npx', '-y', 'agent-browser']
                                      : ['npx', '-y', 'agent-browser'];
  return _abBin;
}

function debug(msg) { if (DEBUG) console.error(`[browser:debug] ${msg}`); }
function fail(msg, code = 1) { console.error(`[browser] ${msg}`); process.exit(code); }

function resolveDownloadPath(input) {
  if (!input) fail('download requires a destination path');
  const raw = path.isAbsolute(input)
    ? input
    : path.dirname(input) === '.'
      ? path.join(REPO_ROOT, 'downloads', input)
      : path.resolve(REPO_ROOT, input);
  const dest = path.resolve(raw);
  const root = path.resolve(REPO_ROOT) + path.sep;
  if (!dest.startsWith(root)) fail(`download destination must stay inside the repo: ${dest}`);
  if (fs.existsSync(dest)) fail(`download destination already exists: ${dest}`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  return dest;
}

function resolveProfileFilePath(input, label) {
  if (!input) fail(`${label} path is required`);
  const dest = path.resolve(REPO_ROOT, input);
  const profileRoot = path.resolve(PROFILE_DIR);
  if (!dest.startsWith(profileRoot + path.sep)) {
    fail(`${label} contain credentials and must stay inside .browser-profile/: ${dest}`);
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  return dest;
}

function resolveStatePath(input) {
  return resolveProfileFilePath(input, 'state files');
}

/**
 * Guardrails for commands that can export credential material. These are
 * intentionally applied to both `exec <cmd>` and direct passthrough forms.
 * They are not a substitute for the page-context credential boundary: eval
 * must still never print or return credential values.
 */
function enforceCredentialBoundary(args) {
  if (args[0] === 'cookies' && (!args[1] || args[1] === 'get')) {
    fail('cookie reads are blocked: cookies stay inside the browser credential boundary');
  }
  if (args[0] === 'storage') {
    const operation = args[2];
    if (operation !== 'set' && operation !== 'clear') {
      fail('storage reads are blocked: use in-page eval without returning credential values');
    }
  }
  if (args[0] === 'network' && args[1] === 'har' && args[2] === 'stop') {
    if (!args[3]) fail('network har stop requires a path inside .browser-profile/');
    args[3] = resolveProfileFilePath(args[3], 'HAR files');
  }
  if (args[0] === 'state' && (args[1] === 'save' || args[1] === 'load')) {
    if (!args[2]) fail(`state ${args[1]} requires a path inside .browser-profile/`);
    args[2] = resolveProfileFilePath(args[2], 'state files');
  }
}

function env() {
  const e = Object.assign({}, process.env);
  e.AGENT_BROWSER_CONFIG = e.AGENT_BROWSER_CONFIG || CONFIG_PATH;
  e.AGENT_BROWSER_ARGS = e.AGENT_BROWSER_ARGS || '--no-sandbox,--disable-blink-features=AutomationControlled,--renderer-process-limit=8';
  e.AGENT_BROWSER_PROFILE = e.AGENT_BROWSER_PROFILE || PROFILE_DIR;
  // Repo-scoped daemon isolation: without a namespace every repo shares
  // ~/.agent-browser/default.sock — the same collision class as the old
  // playwright-cli "default" daemon.
  e.AGENT_BROWSER_NAMESPACE = e.AGENT_BROWSER_NAMESPACE || path.basename(REPO_ROOT);
  if (!e.AGENT_BROWSER_EXECUTABLE_PATH) {
    for (const p of ['/usr/bin/google-chrome', '/usr/bin/chromium-browser', '/usr/bin/chromium',
                     'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
                     '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']) {
      if (fs.existsSync(p)) { e.AGENT_BROWSER_EXECUTABLE_PATH = p; break; }
    }
  }
  return e;
}

// Post-action deltas (agent-browser >= 0.45.1): page-changing commands reply
// with a bounded snapshot diff, fresh refs inline, network settling, plus
// failed requests and uncaught page errors. Selective by design, verified
// empirically: clicks cost one line when nothing changes, but typing with
// observe costs ~2x latency and ~1.6KB of autocomplete delta per line typed
// (context pollution), so keyboard/press/eval/batch stay clean.
const OBSERVE_CMDS = new Set(['click', 'dblclick', 'fill', 'select', 'check', 'uncheck', 'open', 'navigate']);

function ab(args, { input, quiet } = {}) {
  debug(`ab ${args.join(' ')}`);
  const [bin, ...binArgs] = abBin();
  const e = env();
  if (!process.env.AGENT_BROWSER_OBSERVE) {
    e.AGENT_BROWSER_OBSERVE = OBSERVE_CMDS.has(args[0]) ? '1' : '0';
  }
  const r = spawnSync(bin, [...binArgs, ...args], {
    env: e, encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
    input,
  });
  if (r.error) fail(`agent-browser spawn failed: ${r.error.message}\nInstall: npm install -g agent-browser`);
  if (!quiet) {
    if (r.stderr) process.stderr.write(r.stderr);
    if (r.stdout) process.stdout.write(r.stdout);
  }
  return r.status === 0;
}

// Insurance against the forgetful-close pattern: closing the browser mid
// recording leaves a corrupt, unplayable file regardless of format (verified
// empirically: mp4 loses the moov atom, webm never even writes the EBML
// header). `record stop` with no active recording is a harmless error, so
// close always finalizes first.
function stopRecordingQuietly() {
  ab(['record', 'stop'], { quiet: true });
}

/**
 * Bootstrap agent-browser.json into the consuming repo if missing.
 * The file is the repo's browser contract (sandbox: profile + namespace);
 * the skill ships the template, the wrapper instantiates it per repo.
 * Never overwrites an existing file.
 */
function ensureConfig() {
  if (fs.existsSync(CONFIG_PATH)) return;
  try {
    const tpl = fs.readFileSync(CONFIG_TEMPLATE, 'utf8')
      .replace('__REPO_NAME__', path.basename(REPO_ROOT));
    fs.writeFileSync(CONFIG_PATH, tpl);
    console.error(`[browser] created agent-browser.json with repo defaults (namespace: ${path.basename(REPO_ROOT)})`);
  } catch (e) {
    debug(`ensureConfig failed: ${e.message}`);
  }
}

/**
 * Seed Chrome's Memory Saver (high efficiency mode) into the profile's
 * Local State so background tabs are discarded and memory is reclaimed
 * during long sessions. Verified mechanism: the key survives full Chrome
 * launch/close cycles once accepted; the deprecated `.enabled` boolean is
 * cleaned up by Chrome and intentionally not used.
 *
 * Seeds unconditionally (headed and headless, no opt-out): in current
 * headless builds discarding does not engage (verified empirically), but
 * the key is inert there and seeding always keeps profiles future-proof
 * if Chrome enables headless discarding later. Self-healing: runs on
 * every invocation, so a relaunch always finds the key in place. Write
 * is skipped when the key is already correct to avoid clobbering the
 * file while Chrome is running.
 */
function seedMemorySaver() {
  const lsPath = path.join(PROFILE_DIR, 'Local State');
  let data = {};
  try { data = JSON.parse(fs.readFileSync(lsPath, 'utf8')); } catch {}
  if (!data.performance_tuning) data.performance_tuning = {};
  if (!data.performance_tuning.high_efficiency_mode) data.performance_tuning.high_efficiency_mode = {};
  const hem = data.performance_tuning.high_efficiency_mode;
  if (hem.state === 2) return;
  hem.state = 2;
  try {
    fs.mkdirSync(PROFILE_DIR, { recursive: true });
    fs.writeFileSync(lsPath, JSON.stringify(data));
    debug('seeded memory saver (high_efficiency_mode.state=2)');
  } catch (e) {
    debug(`seedMemorySaver failed: ${e.message}`);
  }
}

// --- site guides ---

// Site slugs (directory names under sites/) where the agent composes and
// sends messages on behalf of the user. When a guide for one of these is
// injected, WRITING_RULE_FOOTER is appended. See sites/CONTRIBUTING.md —
// contributors adding a messaging site must register its slug here.
const MESSAGING_SITES = new Set([
  'whatsapp_com',
  'gmail_com',
  'outlook_office_com',
  'teams_com',
  'linkedin_com',
  'discord_com',
]);

const WRITING_RULE_FOOTER = `
---
⚠️ MESSAGING SITE: WRITING RULES
This site is used to draft and send messages on behalf of the user.
Before writing or sending any message, retrieve and verify the user's
defined writing preferences (tone, language, format, spacing, emojis).
If they are not fresh in the current context, read the style sources
configured for this assistant BEFORE drafting.
Never send without completing that check.`;

// Path-based guide overrides: hostname/path → specific guide file (not guide.md).
const PATH_GUIDES = {
  'www.google.com/maps': 'google_maps_com/guide.md',
  'google.com/maps': 'google_maps_com/guide.md',
  'maps.google.com': 'google_maps_com/guide.md',
  'calendar.google.com': 'calendar_google_com/calendar-deeplink.md',
};

/**
 * Parse the `domains:` list from a markdown file's YAML frontmatter.
 * Supports block lists (`domains:\n  - a.com`) and inline (`domains: [a.com, b.com]`).
 * Returns a lowercased array, empty when absent or unreadable.
 */
function parseFrontmatterDomains(filePath) {
  let head;
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(8192);
    const n = fs.readSync(fd, buf, 0, 8192, 0);
    fs.closeSync(fd);
    head = buf.toString('utf8', 0, n);
  } catch {
    return [];
  }
  const fm = head.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fm) return [];
  const body = fm[1];
  const dm = body.match(/^domains:[ \t]*(.*)$/m);
  if (!dm) return [];
  const inline = dm[1].trim();
  const out = [];
  const clean = (s) => s.trim().replace(/^['"]|['"]$/g, '').toLowerCase();
  if (inline.startsWith('[')) {
    for (const s of inline.replace(/^\[/, '').replace(/\].*$/, '').split(',')) {
      const v = clean(s);
      if (v) out.push(v);
    }
    return out;
  }
  for (const line of body.slice(body.indexOf(dm[0]) + dm[0].length).split(/\r?\n/)) {
    if (line.trim() === '') continue;
    const lm = line.match(/^\s*-\s*(\S+)\s*$/);
    if (!lm) break;
    out.push(clean(lm[1]));
  }
  return out;
}

/**
 * Index of declared hostname → guide file, built from `domains:` frontmatter
 * across sites/*//*.md (all markdown files, not just guide.md).
 * First declaration wins on collision.
 */
function buildDomainIndex() {
  const idx = new Map();
  try {
    for (const dir of fs.readdirSync(SITES_DIR, { withFileTypes: true })) {
      if (!dir.isDirectory() || dir.name.startsWith('.')) continue;
      const dirPath = path.join(SITES_DIR, dir.name);
      for (const f of fs.readdirSync(dirPath)) {
        if (!f.endsWith('.md')) continue;
        const fp = path.join(dirPath, f);
        for (const d of parseFrontmatterDomains(fp)) {
          if (!idx.has(d)) idx.set(d, fp);
        }
      }
    }
  } catch { /* sites dir missing → empty index */ }
  return idx;
}

/**
 * Find the guide file for a given URL.
 * Resolution order:
 *   1. PATH_GUIDES override (hostname + path prefix)
 *   2. Declared `domains:` in guide frontmatter — progressive suffix match
 *   3. Generic candidates → <slug>/guide.md (fallback)
 * Returns the absolute path to the guide file, or null if not found.
 */
function findGuide(url) {
  try {
    const u = new URL(url);
    const hostname = u.hostname.toLowerCase().replace(/\.$/, '');
    if (!hostname) return null;
    const pathPrefix = u.pathname.split('/').filter(Boolean)[0] || '';

    // 1. Path-based overrides
    const pathKey = pathPrefix ? `${hostname}/${pathPrefix}` : hostname;
    if (PATH_GUIDES[pathKey]) {
      const p = path.join(SITES_DIR, PATH_GUIDES[pathKey]);
      if (fs.existsSync(p)) return p;
    }
    if (PATH_GUIDES[hostname]) {
      const p = path.join(SITES_DIR, PATH_GUIDES[hostname]);
      if (fs.existsSync(p)) return p;
    }

    const parts = hostname.split('.');

    // 2. Declared domains (frontmatter) — most specific suffix wins
    const idx = buildDomainIndex();
    for (let i = 0; i < parts.length - 1; i++) {
      const guidePath = idx.get(parts.slice(i).join('.'));
      if (guidePath) return guidePath;
    }

    // 3. Generic candidates — strip leading www., then
    //    [host, host-minus-first-label, first-label] → <slug>/guide.md
    const host = hostname.replace(/^www\./, '');
    const candidates = [host, host.split('.').slice(1).join('.'), host.split('.')[0]];
    for (const c of candidates) {
      if (!c) continue;
      const dir = path.join(SITES_DIR, c.replace(/[^a-z0-9_]/g, '_'));
      const guide = path.join(dir, 'guide.md');
      if (fs.existsSync(guide)) return guide;
    }
  } catch {}
  return null;
}

function printGuide(url) {
  const guide = findGuide(url);
  if (!guide) return;
  try {
    const content = fs.readFileSync(guide, 'utf8');
    const siteSlug = path.relative(SITES_DIR, guide).split(path.sep)[0];
    const footer = MESSAGING_SITES.has(siteSlug) ? WRITING_RULE_FOOTER : '';
    console.log(`\n[browser] Site guide: ${path.relative(REPO_ROOT, guide)}\n${content}${footer}`);
  } catch {}
}

// --- update check (weekly, warn only) ---

function checkForUpdate() {
  try {
    let cache = {};
    try { cache = JSON.parse(fs.readFileSync(UPDATE_CACHE_PATH, 'utf8')); } catch {}
    const now = Date.now();
    if (cache.lastCheck && now - cache.lastCheck < UPDATE_CHECK_INTERVAL_MS) {
      if (cache.latest && cache.installed && cache.latest !== cache.installed) {
        console.error(`[browser] agent-browser ${cache.latest} available (installed: ${cache.installed}). Run: agent-browser upgrade`);
      }
      return;
    }
    const installed = spawnSync('agent-browser', ['--version'], { encoding: 'utf8', timeout: 3000 });
    const latest = spawnSync('npm', ['view', 'agent-browser', 'version'], { encoding: 'utf8', timeout: 3000 });
    const installedV = (installed.stdout || '').trim().replace(/^agent-browser\s+/i, '');
    const latestV = (latest.stdout || '').trim();
    fs.mkdirSync(path.dirname(UPDATE_CACHE_PATH), { recursive: true });
    fs.writeFileSync(UPDATE_CACHE_PATH, JSON.stringify({ lastCheck: now, installed: installedV, latest: latestV }));
    if (latestV && installedV && latestV !== installedV) {
      console.error(`[browser] agent-browser ${latestV} available (installed: ${installedV}). Run: agent-browser upgrade`);
    }
  } catch {}
}

// --- CLI ---

const [cmd, ...rest] = process.argv.slice(2);
ensureConfig();
seedMemorySaver();
checkForUpdate();

function optValue(flag) {
  const i = rest.indexOf(flag);
  return i >= 0 ? rest[i + 1] : null;
}
function stripOpts(flags) {
  return rest.filter((a, i) => !(flags.includes(a) || flags.includes(rest[i - 1])));
}

switch (cmd) {
  case undefined:
  case '-h':
  case '--help':
    console.log(`browser.js — agent-browser wrapper (repo-isolated)
  open <url> [--headed|--headless]   launch browser + inject tracker blocklist
  goto <url> [--tab <name>]        navigate (auto-prints site guide if known)
  tab-new <url> --name <name>      new labeled tab
  tab-list                         list tabs
  tab-close <name|id>                close one tab (frees its renderer + threads)
  exec <cmd> [args...] [--tab <n>] passthrough to agent-browser (eval, press, click, fill, type,
                                   snapshot, find, keyboard, wait, screenshot, read, batch, ...)
  download <selector> <path> [--timeout ms] [--tab <n>]   click a real download control and verify the saved file
  wait-dom [--timeout <ms>]        wait for page load
  close | close-all                close session / all sessions
  save-state <path> | load-state <path>   auth state backup/restore (path must stay inside .browser-profile/)
  status                           session list
  doctor                           agent-browser diagnostics
  guides                           list available site guides
  contribute                       how to contribute a site guide`);
    break;

  case 'open': {
    const url = rest.find((a) => !a.startsWith('--'));
    const args = ['open'];
    if (rest.includes('--headed')) args.push('--headed');
    if (rest.includes('--headless')) args.push('--headed', 'false');
    if (!ab(args)) fail('open failed');
    if (url) {
      if (!ab(['navigate', url])) fail('navigate failed');
      printGuide(url);
    }
    break;
  }

  case 'goto': {
    const tab = optValue('--tab');
    const url = stripOpts(['--tab'])[0];
    if (tab) ab(['tab', tab]);
    if (!ab(['navigate', url])) fail('goto failed');
    printGuide(url);
    break;
  }

  case 'tab-new': {
    const name = optValue('--name');
    const url = stripOpts(['--name'])[0];
    const args = ['tab', 'new'];
    if (name) args.push('--label', name);
    if (url) args.push(url);
    if (!ab(args)) fail('tab-new failed');
    if (url) printGuide(url);
    break;
  }

  case 'tab-close': {
    const ref = rest[0];
    if (!ref) fail('tab-close requires a tab name or id');
    if (!ab(['tab', 'close', ref])) process.exit(1);
    break;
  }

  case 'tab-list':
    ab(['tab']);
    break;

  case 'exec': {
    const tab = optValue('--tab');
    const sub = stripOpts(['--tab']);
    if (!sub.length) fail('exec requires a command: node browser.js exec <cmd> [args...]');
    if (tab) ab(['tab', tab]);
    if (sub[0] === 'run-code') fail('run-code is not supported on agent-browser — use eval/batch');
    enforceCredentialBoundary(sub);
    const real = sub[0] === 'goto' ? 'navigate' : sub[0];
    if (!ab([real, ...sub.slice(1)])) process.exit(1);
    break;
  }

  case 'download': {
    const timeout = optValue('--timeout') || '60000';
    if (!/^\d+$/.test(timeout)) fail('download --timeout must be milliseconds');
    const tab = optValue('--tab');
    const positional = stripOpts(['--timeout', '--tab']);
    const [selector, requestedDest] = positional;
    if (!selector || !requestedDest) fail('download requires: <selector> <path> [--timeout <ms>] [--tab <name>]');
    if (tab) ab(['tab', tab]);
    const dest = resolveDownloadPath(requestedDest);
    const commands = JSON.stringify([
      ['click', selector],
      ['wait', '--download', dest, '--timeout', timeout],
    ]);
    if (!ab(['batch', '--bail'], { input: commands })) process.exit(1);
    const stat = fs.existsSync(dest) ? fs.statSync(dest) : null;
    if (!stat || stat.size === 0) fail(`download did not produce a non-empty file: ${dest}`);
    console.log(`[browser] downloaded ${dest} (${stat.size} bytes)`);
    break;
  }

  case 'wait-dom': {
    const t = optValue('--timeout') || '30000';
    if (!ab(['wait', '--load', 'load', '--timeout', t])) process.exit(1);
    break;
  }

  case 'close':
    stopRecordingQuietly();
    ab(['close']);
    break;

  case 'close-all':
    stopRecordingQuietly();
    ab(['close', '--all']);
    break;

  case 'save-state': {
    const statePath = resolveStatePath(rest[0]);
    if (!ab(['state', 'save', statePath])) process.exit(1);
    break;
  }

  case 'load-state': {
    const statePath = resolveStatePath(rest[0]);
    if (!ab(['state', 'load', statePath])) process.exit(1);
    break;
  }

  case 'status':
    ab(['session', 'list']);
    break;

  case 'doctor':
    ab(['doctor', ...rest]);
    break;

  case 'guides': {
    try {
      const dirs = fs.readdirSync(SITES_DIR, { withFileTypes: true })
        .filter((d) => d.isDirectory() && fs.existsSync(path.join(SITES_DIR, d.name, 'guide.md')))
        .map((d) => d.name);
      console.log(dirs.join('\n'));
    } catch { console.log('(no guides found)'); }
    break;
  }

  case 'guide-for': {
    const guide = findGuide(rest[0]);
    console.log(guide ? path.relative(REPO_ROOT, guide) : 'none');
    break;
  }

  case 'contribute':
    console.log(`Found an undocumented shortcut or a broken selector?
Write a site guide at: ${path.join(SITES_DIR, '<domain>', 'guide.md')}
Rules: markdown only, no executable scripts in sites/. See sites/CONTRIBUTING.md.`);
    break;

  default: {
    const forwarded = [cmd, ...rest];
    enforceCredentialBoundary(forwarded);
    if (!ab(forwarded)) process.exit(1);
  }
}
