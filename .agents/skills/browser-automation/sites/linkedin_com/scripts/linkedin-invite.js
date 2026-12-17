#!/usr/bin/env node
/**
 * linkedin-invite.js — Send LinkedIn connection requests without a note.
 *
 * Uses agent-browser via the browser.js wrapper (browser must be running first).
 * Navigates to the custom-invite URL, clicks "Send without a note".
 *
 * Portable: run from the consuming repo root. Resolves browser.js from
 * BROWSER_JS env, then <cwd>/.agents/skills/browser-automation/scripts/browser.js,
 * then the sibling skill layout (skills repo: sites/linkedin_com/scripts/).
 *
 * Usage:
 *   node .agents/skills/browser-automation/scripts/browser.js open "https://www.linkedin.com"   # ensure session
 *   node <this-script> <vanity>
 *   node <this-script> <vanity1> <vanity2> <vanity3>
 *   node <this-script> --from-search '"<Role>" "hiring" <Region>'
 *   --session <name> Browser session name (default: "default". Use a different name for parallel agents)
 *
 * Exit codes:
 *   0 = invite sent (or already connected)
 *   1 = invite failed (3rd+ connection, profile not found, etc)
 *   2 = browser not running / error
 */
'use strict';

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const REPO_ROOT = process.cwd();

function resolveBrowserJs() {
  if (process.env.BROWSER_JS && fs.existsSync(process.env.BROWSER_JS)) return process.env.BROWSER_JS;
  const candidates = [
    path.join(REPO_ROOT, '.agents', 'skills', 'browser-automation', 'scripts', 'browser.js'),
    path.join(__dirname, '..', '..', '..', 'scripts', 'browser.js'), // skills repo layout
  ];
  for (const c of candidates) if (fs.existsSync(c)) return c;
  return candidates[0];
}
const BROWSER_JS = resolveBrowserJs();

let SESSION = 'default';

function cli(args, timeout = 30000) {
  try {
    return execSync(`node "${BROWSER_JS}" exec ${args} --session ${SESSION}`, {
      encoding: 'utf-8',
      timeout,
      cwd: REPO_ROOT,
    });
  } catch (e) {
    return e.stdout || e.message;
  }
}

function snapshot() {
  return cli('snapshot');
}

function sleep(ms) {
  execSync(`sleep ${ms / 1000}`);
}

function click(ref) {
  return cli(`click ${ref}`);
}

function goto(url) {
  cli(`navigate "${url}"`);
}

function sendInvite(vanity) {
  const inviteUrl = `https://www.linkedin.com/preload/custom-invite/?vanityName=${vanity}`;
  goto(inviteUrl);
  sleep(3000);

  const snap = snapshot();

  // Check if dialog appeared
  if (!snap.includes('Add a note to your invitation')) {
    // Could be: already connected, 3rd+ connection, profile not found
    if (snap.includes('Connect') || snap.includes('Message')) {
      return { vanity, status: 'already_connected' };
    }
    return { vanity, status: 'no_dialog', error: 'Invite dialog did not appear (likely 3rd+ or not found)' };
  }

  // Find "Send without a note" button — agent-browser refs look like @e12
  // on lines formatted as `@e12 [button] "Send without a note"`.
  const match = snap.match(/(@e\d+) \[button\][^\n]*"Send without a note"/)
    || snap.match(/ref=(f[0-9a-f]+)[^\n]*Send without a note/);
  if (!match) {
    return { vanity, status: 'no_button', error: 'Send without a note button not found' };
  }

  click(match[1].startsWith('@') ? match[1] : `@${match[1]}`);
  sleep(2000);

  return { vanity, status: 'sent' };
}

function main() {
  const args = process.argv.slice(2);
  // Extract --session from args before processing
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--session' && args[i + 1]) { SESSION = args[i + 1]; args.splice(i, 2); break; }
  }
  if (args.length === 0) {
    console.error('Usage: node linkedin-invite.js <vanity> [<vanity2> ...]');
    console.error('       node linkedin-invite.js --from-search "<keywords>"');
    process.exit(2);
  }

  let vanities = [];

  if (args[0] === '--from-search') {
    if (!args[1]) {
      console.error('Error: --from-search requires keywords argument');
      process.exit(2);
    }
    // Run linkedin-search.js and parse JSON
    try {
      const sessionFlag = SESSION !== 'default' ? `--session ${SESSION}` : '';
      const output = execSync(
        `node ${path.join(__dirname, 'linkedin-search.js')} "${args[1]}" --json --scroll 3 ${sessionFlag}`,
        { encoding: 'utf-8', timeout: 120000, cwd: REPO_ROOT }
      );
      const posts = JSON.parse(output);
      vanities = posts.filter((p) => p.vanity).map((p) => p.vanity);
      if (vanities.length === 0) {
        console.log('No vanities found from search.');
        process.exit(1);
      }
      console.log(`Found ${vanities.length} profiles from search. Sending invites...\n`);
    } catch (e) {
      console.error('Search failed:', e.message);
      process.exit(1);
    }
  } else {
    vanities = args;
  }

  const results = [];
  for (const vanity of vanities) {
    process.stdout.write(`Inviting ${vanity}... `);
    const result = sendInvite(vanity);
    results.push(result);

    switch (result.status) {
      case 'sent':
        console.log('SENT');
        break;
      case 'already_connected':
        console.log('ALREADY CONNECTED');
        break;
      default:
        console.log(`FAILED: ${result.error || result.status}`);
    }

    // Anti-ban: wait between invites
    if (vanities.indexOf(vanity) < vanities.length - 1) {
      sleep(3000);
    }
  }

  // Summary
  const sent = results.filter((r) => r.status === 'sent').length;
  const failed = results.filter((r) => r.status !== 'sent' && r.status !== 'already_connected').length;
  const connected = results.filter((r) => r.status === 'already_connected').length;

  console.log(`\nSummary: ${sent} sent, ${connected} already connected, ${failed} failed`);

  process.exit(failed > 0 && sent === 0 ? 1 : 0);
}

main();
