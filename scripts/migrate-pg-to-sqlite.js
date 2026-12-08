#!/usr/bin/env node
/**
 * migrate-pg-to-sqlite.js — one-shot migration: Postgres (DATABASE_URL in .env)
 * -> local SQLite file (jobseeker.db at repo root, or $JOBSEEKER_DB).
 *
 * Preserves ids, converts types:
 *   Date/timestamptz -> ISO-8601 UTC TEXT
 *   JSONB objects     -> JSON TEXT
 *   boolean           -> 0/1
 *
 * Usage: node scripts/migrate-pg-to-sqlite.js [--db <path>]
 * Requires `pg` (still in devDeps until Postgres support is fully dropped).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const { DatabaseSync } = require('node:sqlite');

const REPO_ROOT = path.resolve(__dirname, '..');
const SCHEMA_SQL = path.join(REPO_ROOT, 'schema.sqlite.sql');

const args = process.argv.slice(2);
const dbIdx = args.indexOf('--db');
const DB_PATH = dbIdx !== -1 ? args[dbIdx + 1] : (process.env.JOBSEEKER_DB || path.join(REPO_ROOT, 'jobseeker.db'));

function loadEnv(envPath) {
  const out = {};
  if (!fs.existsSync(envPath)) return out;
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq === -1) continue;
    let v = t.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[t.slice(0, eq).trim()] = v;
  }
  return out;
}

const TABLES = [
  'users', 'applications', 'career_portals', 'company_registrations',
  'messages', 'outreach_contacts', 'outreach_messages', 'outreach_posts',
  'preferences',
];

// Columns stored as JSON TEXT in SQLite (were JSONB in Postgres)
const JSON_COLS = new Set(['data']);
const BOOL_COLS = new Set(['profile_completed']);

function convert(val, col) {
  if (val === null || val === undefined) return null;
  if (JSON_COLS.has(col)) return typeof val === 'string' ? val : JSON.stringify(val);
  if (BOOL_COLS.has(col)) return val ? 1 : 0;
  if (val instanceof Date) return val.toISOString();
  return val;
}

async function main() {
  const env = loadEnv(path.join(REPO_ROOT, '.env'));
  if (!env.DATABASE_URL) {
    console.error('[migrate] DATABASE_URL not set in .env — nothing to migrate from.');
    process.exit(1);
  }

  const pg = new Client({ connectionString: env.DATABASE_URL });
  await pg.connect();

  const sq = new DatabaseSync(DB_PATH);
  sq.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  sq.exec(fs.readFileSync(SCHEMA_SQL, 'utf8'));

  for (const table of TABLES) {
    const { rows } = await pg.query(`SELECT * FROM ${table}`);
    if (rows.length === 0) { console.log(`${table}: 0 rows`); continue; }
    const cols = Object.keys(rows[0]);
    const colList = cols.join(', ');
    const placeholders = cols.map(() => '?').join(', ');
    const insert = sq.prepare(`INSERT OR REPLACE INTO ${table} (${colList}) VALUES (${placeholders})`);
    const tx = sq.prepare('BEGIN'); tx.run();
    try {
      for (const row of rows) {
        insert.run(...cols.map((c) => convert(row[c], c)));
      }
      sq.prepare('COMMIT').run();
    } catch (e) {
      sq.prepare('ROLLBACK').run();
      throw e;
    }
    console.log(`${table}: ${rows.length} rows`);
  }

  await pg.end();
  sq.close();
  console.log(`\nDone -> ${DB_PATH}`);
}

main().catch((e) => { console.error('[migrate] failed:', e.message); process.exit(1); });
