#!/usr/bin/env node
/**
 * dashboard.js — Local web dashboard for job application pipeline.
 *
 * Serves a single-page dashboard at http://localhost:7531 that visualizes
 * the kanban pipeline, funnel stats, and recent activity from the DB.
 *
 * Usage:
 *   node scripts/dashboard.js                Start dashboard on port 7531
 *   node scripts/dashboard.js --port 8080    Use custom port
 *   node scripts/dashboard.js --open         Open in browser automatically
 *
 * The agent should open this at the end of a round (apply, news, daily)
 * so the user can visually review the pipeline status.
 *
 * No external dependencies beyond `node:sqlite` (Node 26+ built-in).
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { getDb, parseJsonCols, REPO_ROOT } = require('../lib/db');

const ACTIVE_STAGES = [
  'discovered', 'contacted', 'applied', 'in_review',
  'screening', 'interview', 'offer', 'hired',
];
const CLOSED_STAGES = ['rejected', 'withdrawn', 'skipped'];

function inClause(stages) {
  return stages.map(() => '?').join(',');
}

function fetchPipelineData() {
  const db = getDb();
  const uid = process.env.USER_ID || 1;

  // Active applications by stage
  const active = parseJsonCols(db.prepare(`
    SELECT id, platform, company, role, url, status, applied_at,
           json_extract(data,'$.match') as match,
           json_extract(data,'$.source') as source,
           json_extract(data,'$.location') as location
    FROM applications
    WHERE user_id = ? AND status IN (${inClause(ACTIVE_STAGES)})
    ORDER BY CASE
      WHEN status = 'offer' THEN 0
      WHEN status = 'interview' THEN 1
      WHEN status = 'screening' THEN 2
      WHEN status = 'in_review' THEN 3
      WHEN status = 'applied' THEN 4
      WHEN status = 'contacted' THEN 5
      WHEN status = 'discovered' THEN 6
    END, applied_at DESC
  `).all(uid, ...ACTIVE_STAGES));

  // Closed applications
  const closed = db.prepare(`
    SELECT id, platform, company, role, status, applied_at
    FROM applications
    WHERE user_id = ? AND status IN (${inClause(CLOSED_STAGES)})
    ORDER BY applied_at DESC
    LIMIT 20
  `).all(uid, ...CLOSED_STAGES);

  // Funnel counts
  const funnel = db.prepare(`
    SELECT status, count(*) as count
    FROM applications
    WHERE user_id = ?
    GROUP BY status
  `).all(uid);

  // Recent messages
  let messages = [];
  try {
    messages = db.prepare(`
      SELECT id, channel, direction, sender, subject, body, draft, status, received_at, sent_at
      FROM messages
      WHERE user_id = ?
      ORDER BY COALESCE(received_at, sent_at) DESC
      LIMIT 10
    `).all(uid);
  } catch { /* table may be empty schema-wise */ }

  // Company registrations summary
  let targets = [];
  try {
    targets = db.prepare(`
      SELECT registration_status, count(*) as count
      FROM company_registrations
      WHERE user_id = ?
      GROUP BY registration_status
    `).all(uid);
  } catch { /* ignore */ }

  // Strategy
  let strategy = null;
  try {
    const strategyRow = db.prepare(
      `SELECT json_extract(data,'$.strategy') as strategy FROM users WHERE id = ?`
    ).get(uid);
    if (strategyRow && strategyRow.strategy) {
      try { strategy = JSON.parse(strategyRow.strategy); } catch { strategy = strategyRow.strategy; }
    }
  } catch { /* ignore */ }

  // User name
  let userName = '';
  try {
    const u = db.prepare(`SELECT name FROM users WHERE id = ?`).get(uid);
    userName = u?.name || '';
  } catch { /* ignore */ }

  // Last activity
  const lastActivity = db.prepare(
    `SELECT max(applied_at) as last_application FROM applications WHERE user_id = ?`
  ).get(uid);

  return {
    active,
    closed,
    funnel: funnel.reduce((acc, r) => { acc[r.status] = parseInt(r.count); return acc; }, {}),
    messages,
    targets: targets.reduce((acc, r) => { acc[r.registration_status] = parseInt(r.count); return acc; }, {}),
    strategy,
    userName,
    lastApplication: lastActivity?.last_application || null,
    generatedAt: new Date().toISOString(),
  };
}

function getDashboardHTML() {
  let html = fs.readFileSync(path.join(REPO_ROOT, 'scripts', 'templates', 'dashboard.html'), 'utf8');
  // Inject docs_url from DB if available
  try {
    const { getSocial } = require('./social');
    const docsUrl = getSocial().docs_url;
    if (docsUrl) {
      html = html.replace('id="docs-link" href="#"', `id="docs-link" href="${docsUrl}"`);
    }
  } catch (e) { console.error('[dashboard] docs link inject failed:', (e.message||'').slice(0,200)); }
  return html;
}

function parseArgs() {
  const args = process.argv.slice(2);
  let port = 7531;
  let open = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--port' && args[i + 1]) { port = parseInt(args[i + 1]); i++; }
    if (args[i] === '--open') open = true;
    if (args[i] === '-h' || args[i] === '--help') {
      console.log(`Usage: node scripts/dashboard.js [--port <n>] [--open]

  --port <n>   Port number (default: 7531)
  --open       Open in default browser automatically
`);
      process.exit(0);
    }
  }
  return { port, open };
}

function main() {
  const { port, open } = parseArgs();

  const server = http.createServer(async (req, res) => {
    if (req.url === '/api/data') {
      try {
        const data = fetchPipelineData();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(data));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
      return;
    }

    if (req.url === '/' || req.url === '/index.html') {
      const html = getDashboardHTML();
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }

    res.writeHead(404);
    res.end('Not found');
  });

  server.listen(port, '127.0.0.1', () => {
    const url = `http://localhost:${port}`;
    console.log(`\n  Job Seeker Dashboard running at ${url}\n`);
    console.log(`  Press Ctrl+C to stop.\n`);

    if (open) {
      const { exec } = require('child_process');
      const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open';
      exec(`${cmd} ${url}`);
    }
  });
}

main();
