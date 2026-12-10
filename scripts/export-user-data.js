#!/usr/bin/env node
/**
 * export-user-data.js — Dump users.data as JSON for the portable site scripts
 * in .agents/skills/browser-automation/sites/<site>/scripts/ (--profile input).
 *
 * Usage:
 *   node scripts/export-user-data.js [--out /tmp/users-data.json] [--user-id 1]
 *
 * Default output: /tmp/users-data.json (override with --out).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { getDb } = require('../lib/db');

const args = process.argv.slice(2);
let out = '/tmp/users-data.json';
let userId = 1;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out' && args[i + 1]) { out = args[i + 1]; i++; }
  else if (args[i] === '--user-id' && args[i + 1]) { userId = parseInt(args[i + 1], 10); i++; }
  else if (args[i] === '-h' || args[i] === '--help') {
    console.log('Usage: node scripts/export-user-data.js [--out <file>] [--user-id <n>]');
    process.exit(0);
  }
}

const db = getDb();
const row = db.prepare('SELECT data FROM users WHERE id = ?').get(userId);
if (!row) {
  console.error(`Error: user id ${userId} not found in DB`);
  process.exit(1);
}
const data = typeof row.data === 'string' ? JSON.parse(row.data) : row.data;
const resolved = path.isAbsolute(out) ? out : path.resolve(process.cwd(), out);
fs.writeFileSync(resolved, JSON.stringify(data, null, 2));
console.log(`users.data exported to ${resolved}`);
