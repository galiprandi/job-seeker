#!/usr/bin/env node
/**
 * linkedin-search.js — Search LinkedIn posts for job openings and extract contacts.
 *
 * Uses agent-browser via the browser.js wrapper (browser must be running first).
 * Extracts: author name, profile URL (vanity), post content, email (if visible).
 * Outputs JSON array to stdout.
 *
 * Usage:
 *   node .agents/skills/browser-automation/scripts/browser.js open "https://www.linkedin.com"   # ensure session
 *   node linkedin-search.js '"<Your Role>" "hiring" <Region>'
 *   node linkedin-search.js '"<Your Role>" "hiring" <Region>' --scroll 3
 *   node linkedin-search.js '"<Your Role>" "<Your City>" "hiring"' --json
 *
 * Flags:
 *   --scroll <n>   Number of times to scroll down for more results (default: 2)
 *   --json         Output raw JSON (default: human-readable table)
 *   --session <name> Browser session name (default: "default". Use a different name for parallel agents)
 *
 * Exit codes:
 *   0 = success (results found)
 *   1 = no results found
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
  // --urls exposes link hrefs (needed to extract profile vanities).
  return cli('snapshot --urls');
}

function scroll(amount = 5000) {
  cli(`eval "window.scrollBy(0, ${amount})"`);
}

function sleep(ms) {
  execSync(`sleep ${ms / 1000}`);
}

// Eval-based extractor: LinkedIn obfuscates class names and `snapshot -i`
// omits post body text, so DOM parsing of the snapshot no longer works.
// Anchor on the "Open control menu for post by X" button (stable aria name),
// climb to the post container, and pull author/vanity/text/email from it.
const EXTRACT_EVAL = String.raw`(function(){
  var btns=[].slice.call(document.querySelectorAll('button')).filter(function(b){
    return /open control menu for post by/i.test((b.getAttribute('aria-label')||'')+' '+(b.textContent||''));
  });
  var out=[];
  btns.forEach(function(b){
    var m=((b.getAttribute('aria-label')||'')+' '+(b.textContent||'')).match(/open control menu for post by\s+(.+?)\s*$/i);
    var author=m?m[1].trim():'';
    // climb until the container grows into the whole feed (>1200 chars or >10 children)
    var el=b,post=null;
    for(var i=0;i<10&&el;i++){
      el=el.parentElement; if(!el)break;
      var t=(el.innerText||'').length, k=el.children.length;
      if(t>1200||k>10){ if(post)break; else break; }
      post=el;
    }
    if(!post) return;
    var box=post;
    var vanity=null;
    var a=box.querySelector('a[href*="/in/"]');
    if(a){var mm=a.href.match(/\/in\/([^/?]+)/); if(mm)vanity=mm[1];}
    var email=null;
    var mail=box.querySelector('a[href^="mailto:"]');
    if(mail)email=mail.href.replace('mailto:','');
    var lines=(box.innerText||'').split('\n').map(function(l){return l.trim()}).filter(function(l){
      return l && !/^(like|comment|repost|send|follow|reaction|open control|\d+[smhdwy]\b|·| promoted|suggested)/i.test(l) && l.length>2;
    });
    var content=lines.join(' ').substring(0,500);
    if(author||content)out.push({author:author,vanity:vanity,email:email,content:content});
  });
  return JSON.stringify(out);
})()`;

function parseEvalEnvelope(out) {
  try {
    const env = JSON.parse(out);
    const r = env && env.data ? env.data.result : undefined;
    if (typeof r === 'string') { try { return JSON.parse(r); } catch { return r; } }
    return r;
  } catch {
    return null;
  }
}

function evalExtractPosts() {
  const b64 = Buffer.from(EXTRACT_EVAL, 'utf8').toString('base64');
  const out = cli(`eval --json -b ${b64}`);
  const parsed = parseEvalEnvelope(out);
  return Array.isArray(parsed) ? parsed : [];
}

function filterRelevant(posts, keywords) {
  // Extract search terms from the keywords string (split by OR, strip quotes)
  const searchTerms = keywords
    .toLowerCase()
    .split(/\s+or\s+|\s+and\s+/)
    .map((t) => t.replace(/["']/g, '').trim())
    .filter((t) => t.length > 2);

  // Also include common hiring terms
  const hiringTerms = ['hiring', 'buscamos', 'looking for', 'vacante', 'oportunidad', 'remote', 'remoto'];
  const allTerms = [...searchTerms, ...hiringTerms];

  return posts.filter((p) => {
    const content = (p.content || '').toLowerCase();
    return allTerms.some((term) => content.includes(term));
  });
}

function dedupe(posts) {
  const seen = new Set();
  return posts.filter((p) => {
    const key = p.vanity || p.author;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error('Usage: node linkedin-search.js "<keywords>" [--scroll <n>] [--json]');
    process.exit(2);
  }

  const keywords = args[0];
  let scrollCount = 2;
  let jsonOutput = false;

  for (let i = 1; i < args.length; i++) {
    if (args[i] === '--scroll' && args[i + 1]) {
      scrollCount = parseInt(args[i + 1], 10);
      i++;
    }
    else if (args[i] === '--session' && args[i + 1]) { SESSION = args[i + 1]; i++; }
    if (args[i] === '--json') jsonOutput = true;
  }

  const encodedKeywords = encodeURIComponent(keywords);
  const searchUrl = `https://www.linkedin.com/search/results/content/?keywords=${encodedKeywords}&sortBy=%22date_posted%22`;

  // Navigate to search (exec navigate forwards --session; wrapper goto does not)
  cli(`navigate "${searchUrl}"`);
  sleep(5000);

  // Collect posts from initial load + scrolls
  let allPosts = [];
  allPosts.push(...evalExtractPosts());

  for (let i = 0; i < scrollCount; i++) {
    scroll(5000);
    sleep(3000);
    allPosts.push(...evalExtractPosts());
  }

  // Dedupe and filter
  const unique = dedupe(allPosts);
  const relevant = filterRelevant(unique, keywords);

  if (relevant.length === 0) {
    if (jsonOutput) {
      console.log('[]');
    } else {
      console.log('No relevant posts found.');
    }
    process.exit(1);
  }

  if (jsonOutput) {
    console.log(JSON.stringify(relevant, null, 2));
  } else {
    console.log(`\nFound ${relevant.length} relevant posts:\n`);
    relevant.forEach((p, i) => {
      console.log(`${i + 1}. ${p.author}`);
      console.log(`   Profile: https://www.linkedin.com/in/${p.vanity}/`);
      if (p.email) console.log(`   Email:   ${p.email}`);
      const preview = p.content.substring(0, 150).replace(/\n/g, ' ');
      console.log(`   Preview: ${preview}...`);
      console.log();
    });
  }

  process.exit(0);
}

main();
