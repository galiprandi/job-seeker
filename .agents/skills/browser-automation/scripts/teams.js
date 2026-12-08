#!/usr/bin/env node
/**
 * teams.js — Microsoft Teams web CLI.
 *
 * Sends messages via keyboard automation. Teams web supports Markdown.
 *
 * Usage:
 *   node scripts/teams.js send <chatId> --chat-name=<name> <message>   Send message (inline, short)
 *   node scripts/teams.js send <chatId> --chat-name=<name> << 'EOF'     Send message via stdin (long, multiline)
 *   ...message...
 *   EOF
 *   node scripts/teams.js -h|--help                          This help
 *
 * chatId format: 19:meeting_xxx@thread.v2 or 48:notes (personal notes)
 * Opens the chat through Teams search using --chat-name and validates the title.
 *
 * Markdown supported: [#text](url), **bold**, *italic*, - bullet, > quote
 * HTML tags are typed as literal text. Use Markdown instead.
 *
 * How it works:
 *   1. Navigate to the chat (via browser.js wrapper)
 *   2. Wait for div[role=textbox] (poll up to 24s)
 *   3. Focus textbox, clear any existing content
 *   4. Type each line with agent-browser keyboard type <line>
 *   5. Shift+Enter between lines (Enter is newline, NOT send)
 *   6. Meta+Enter after last line (sends the message)
 *
 * Requires: browser.js wrapper in the same directory (scripts/browser.js).
 *           The wrapper resolves .browser-profile from the consuming repo's cwd.
 */
'use strict';

const { execFileSync } = require('child_process');
const path = require('path');

const SCRIPT_DIR = path.resolve(__dirname);
const BROWSER_JS = path.join(SCRIPT_DIR, 'browser.js');
const TEAMS_BASE = 'https://teams.microsoft.com/v2';
const CHAT_ID_RE = /^(?:48:notes|19:[A-Za-z0-9:_@%+=.,-]+)$/;

// The consuming repo's root (cwd), where .browser-profile lives
const CWD = process.cwd();

function fail(msg, code = 1) {
  console.error(`[teams] ${msg}`);
  process.exit(code);
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function browserExec(args, options = {}) {
  const finalArgs = options.tab && (args[0] === 'exec' || args[0] === 'goto')
    ? [...args, '--tab', options.tab]
    : args;
  return execFileSync('node', [BROWSER_JS, ...finalArgs], {
    cwd: CWD,
    encoding: 'utf8',
    timeout: options.timeout || 30000,
    stdio: 'pipe',
  });
}

function evalText(js, options = {}) {
  const out = browserExec(['exec', 'eval', js], options).trim();
  if (!out) return '';
  const lines = out.split('\n').map((line) => line.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    try {
      const parsed = JSON.parse(lines[i]);
      if (typeof parsed === 'string') return parsed;
    } catch {}
  }
  return lines[lines.length - 1] || '';
}

function evalJson(js, options = {}) {
  const text = evalText(js, options);
  try { return JSON.parse(text); } catch { return null; }
}

function normalizeText(value) {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function openChatByName(chatName, options = {}) {
  const target = normalizeText(chatName);
  const targetLiteral = JSON.stringify(target);
  try {
    browserExec(['goto', `${TEAMS_BASE}/`], { timeout: 30000, tab: options.tab });
  } catch {}

  let inputReady = false;
  for (let attempt = 0; attempt < 15; attempt++) {
    sleep(1000);
    try {
      if (evalText("document.getElementById('ms-searchux-input') ? 'ready' : 'no'", { timeout: 15000, tab: options.tab }) === 'ready') {
        inputReady = true;
        break;
      }
    } catch {}
  }
  if (!inputReady) fail('Teams search box not found. Make sure Teams is logged in.');

  try { browserExec(['exec', 'press', 'Escape'], { timeout: 30000, tab: options.tab }); } catch {}
  browserExec(['exec', 'press', 'Ctrl+Alt+G'], { timeout: 30000, tab: options.tab });
  try { browserExec(['exec', 'press', 'Ctrl+a'], { timeout: 30000, tab: options.tab }); } catch {}
  browserExec(['exec', 'keyboard', 'type', chatName], { timeout: 30000, tab: options.tab });

  const resultJs = `(()=>{
    const target=${targetLiteral};
    const norm=function(s){return (s||'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase().replace(/\\s+/g,' ').trim()};
    const options=Array.from(document.querySelectorAll('[role="option"]'));
    const match=options.find(function(o){return o.offsetParent!==null && (o.getAttribute('data-tid')||'').includes('AUTOSUGGEST_SUGGESTION_GOTO') && norm(o.innerText).includes(target)});
    return JSON.stringify({found:!!match,count:options.length});
  })()`;

  let found = false;
  for (let attempt = 0; attempt < 15; attempt++) {
    sleep(1000);
    try {
      const state = evalJson(resultJs, { timeout: 15000, tab: options.tab });
      if (state && state.found) { found = true; break; }
    } catch {}
  }
  if (!found) fail(`No Teams search result matched chat name: ${chatName}`);

  const clickJs = `(()=>{
    const target=${targetLiteral};
    const norm=function(s){return (s||'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase().replace(/\\s+/g,' ').trim()};
    const match=Array.from(document.querySelectorAll('[role="option"]')).find(function(o){return o.offsetParent!==null && (o.getAttribute('data-tid')||'').includes('AUTOSUGGEST_SUGGESTION_GOTO') && norm(o.innerText).includes(target)});
    if(!match) return 'notfound';
    match.click();
    return 'clicked';
  })()`;
  if (evalText(clickJs, { timeout: 15000, tab: options.tab }) !== 'clicked') {
    fail(`Teams search result was not clickable for chat name: ${chatName}`);
  }

  for (let attempt = 0; attempt < 15; attempt++) {
    sleep(1000);
    try {
      const state = evalJson("(()=>JSON.stringify({title:document.title||'',textbox:!!document.querySelector('div[role=textbox]')}))()", { timeout: 15000, tab: options.tab });
      if (state && normalizeText(state.title).includes(target)) return;
    } catch {}
  }
  fail(`Opened chat title did not match expected chat name: ${chatName}`);
}

function usage() {
  console.log(`Usage:
  node scripts/teams.js send <chatId> --chat-name=<exact display name> <message>   Send message (inline, short)
  node scripts/teams.js send <chatId> --chat-name=<exact display name> < file.md    Send message via stdin (long, multiline)
  node scripts/teams.js send <chatId> --replace-draft ...                           Allow replacing an existing unsent draft
  node scripts/teams.js send <chatId> --tab=<named browser tab> ...                 Run inside a named browser tab

chatId format: 19:meeting_xxx@thread.v2 or 48:notes (personal notes)
Teams v2 direct chat URLs are unreliable: they can leave the previously active chat open. Therefore --chat-name is required by default. The script opens the chat through Teams search and validates document.title before typing. Use --url-navigation only as an explicit legacy fallback.

Markdown supported: [#text](url), **bold**, *italic*, - bullet, > quote
HTML tags are typed as literal text. Use Markdown instead.

Examples:
  # Short message to your self-chat/notes
  node scripts/teams.js send 48:notes --chat-name="Your Display Name" "mensaje corto"

  # Long message via stdin (heredoc), isolated in a named browser tab
  node scripts/teams.js send 48:notes --chat-name="Your Display Name" --tab=teams-send << 'EOF'
  📊 Triage report

  46 tickets · 27 overdue

  [#1234](https://example.com/tickets/1234)
  EOF

  # Long message from a file
  cat /tmp/report.md | node scripts/teams.js send 48:notes --chat-name="Your Display Name"`);
}

/**
 * Read stdin as a string.
 */
function readStdin() {
  return new Promise((resolve, reject) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', chunk => data += chunk);
    process.stdin.on('end', () => resolve(data));
    process.stdin.on('error', reject);
  });
}

/**
 * Navigate to a Teams chat and type a message line by line.
 * Uses browser.js wrapper for navigation, agent-browser for typing.
 * Meta+Enter at the end sends the message.
 */
async function sendMessage(chatId, message, options = {}) {
  if (!chatId) fail('send requires <chatId>');
  if (!CHAT_ID_RE.test(chatId)) fail('invalid chatId format; expected 48:notes or a Teams 19:... chat id');
  if (!message || !message.trim()) fail('send requires a message (inline arg or stdin)');

  message = message.trim();

  if (options.chatName) {
    openChatByName(options.chatName, { tab: options.tab });
  } else if (options.urlNavigation) {
    const chatUrl = `${TEAMS_BASE}/chat/${chatId}`;
    try {
      browserExec(['goto', chatUrl], { timeout: 30000, tab: options.tab });
    } catch {}
  } else {
    fail('send requires --chat-name=<exact Teams display name>. Direct URL navigation is unsafe in Teams v2; use --url-navigation only if you accept that risk.');
  }

  // Wait for the textbox to appear. Teams v2 can take 10-20s to render.
  let textboxReady = false;
  for (let attempt = 0; attempt < 12; attempt++) {
    sleep(2000);
    try {
      const state = evalText("document.querySelector('div[role=textbox]') ? 'ready' : 'no'", { timeout: 15000, tab: options.tab });
      if (state === 'ready') { textboxReady = true; break; }
    } catch (e) {
      // eval may fail if page is still loading, retry
    }
  }
  if (!textboxReady) {
    fail('Textbox not found after 24s. Make sure Teams is logged in and the chat exists.');
  }

  // Focus the textbox and protect any existing draft.
  browserExec(['exec', 'eval', "document.querySelector('div[role=textbox]').focus()"], { timeout: 30000, tab: options.tab });
  const existingDraft = evalText("(function(){const el=document.querySelector('div[role=textbox]');return el?el.innerText.trim():''})()", { timeout: 30000, tab: options.tab });
  if (existingDraft && !options.replaceDraft) {
    fail('Refusing to replace an existing unsent draft. Clear it manually or pass --replace-draft.');
  }

  if (existingDraft) {
    try { browserExec(['exec', 'press', 'Ctrl+a'], { timeout: 30000, tab: options.tab }); } catch {}
    try { browserExec(['exec', 'press', 'Meta+a'], { timeout: 30000, tab: options.tab }); } catch {}
    browserExec(['exec', 'press', 'Delete'], { timeout: 30000, tab: options.tab });
  }

  // Type each line with real keystrokes, Shift+Enter between lines
  const lines = message.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length > 0) {
      browserExec(['exec', 'keyboard', 'type', line], { timeout: 30000, tab: options.tab });
    }
    if (i < lines.length - 1) {
      browserExec(['exec', 'press', 'Shift+Enter'], { timeout: 30000, tab: options.tab });
    }
  }

  // Send with Meta+Enter (Cmd+Enter on macOS). In Teams v2, Enter alone is a newline
  // in the contenteditable; Meta+Enter is the actual send shortcut.
  browserExec(['exec', 'press', 'Meta+Enter'], { timeout: 30000, tab: options.tab });

  console.log(JSON.stringify({ status: 'sent', method: 'keyboard', chatId, lines: lines.length, chars: message.length }));
}

// ─── CLI ─────────────────────────────────────────────────────────────────────

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { usage(); process.exit(0); }
    else if (a.startsWith('--')) {
      const [k, ...v] = a.slice(2).split('=');
      if (!v.length && (k === 'chat-name' || k === 'tab') && argv[i + 1] && !argv[i + 1].startsWith('--')) {
        args[k] = argv[++i];
      } else {
        args[k] = v.length ? v.join('=') : true;
      }
    } else {
      args._.push(a);
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const command = args._.shift();

  switch (command) {
    case 'send': {
      const chatId = args._.shift();
      const inlineMsg = args._.join(' ');
      const sendOptions = {
        replaceDraft: !!args['replace-draft'],
        chatName: typeof args['chat-name'] === 'string' ? args['chat-name'] : '',
        urlNavigation: !!args['url-navigation'],
        tab: typeof args.tab === 'string' ? args.tab : '',
      };

      if (inlineMsg) {
        // Message passed as argument (short)
        await sendMessage(chatId, inlineMsg, sendOptions);
      } else if (!process.stdin.isTTY) {
        // Message via stdin (long, multiline, heredoc or pipe)
        const stdinMsg = await readStdin();
        await sendMessage(chatId, stdinMsg, sendOptions);
      } else {
        fail('send requires a message (inline arg or stdin). Run --help for usage.');
      }
      break;
    }
    case '-h':
    case '--help':
      usage();
      break;
    default:
      if (!command) { usage(); process.exit(0); }
      fail(`Unknown command: ${command}. Run --help for usage.`);
  }
}

main().catch(err => fail(err.message));
