#!/usr/bin/env node
/**
 * db.js — Safe SQLite CLI for agents (Node 26+, node:sqlite built-in).
 *
 * DB file: $JOBSEEKER_DB or <repo>/jobseeker.db (auto-created + schema applied).
 * Runs SQL, prints JSON. Read-only by default. Writes require --write.
 *
 * Usage:
 *   node scripts/db.js "<sql>"            # SELECT -> JSON array
 *   node scripts/db.js "<sql>" --write    # INSERT/UPDATE/DELETE/DDL
 *   node scripts/db.js --tables           # list tables
 *   node scripts/db.js --schema <table>   # describe a table
 *   node scripts/db.js --ping             # check DB (path + sqlite version)
 *
 * Dialect: SQLite. JSONB columns are TEXT — rows auto-parse `data` back to
 * objects so consumers see the same shape Postgres JSONB returned.
 *   json_extract(data,'$.key')      -> json_extract(data,'$.key')
 *   json_extract(data,'$.key')     -> json_extract(data,'$.key')
 *   jsonb_set(d,p,v) -> json_set(d,p,v)
 *   NOW()            -> strftime('%Y-%m-%dT%H:%M:%fZ','now')
 *   ILIKE            -> LIKE (ASCII case-insensitive in SQLite)
 *   $1 params        -> ? params (in scripts using the driver directly)
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const REPO_ROOT = path.resolve(__dirname, '..');
const SCHEMA_PATH = path.join(REPO_ROOT, 'schema.sqlite.sql');
const DB_PATH = process.env.JOBSEEKER_DB || path.join(REPO_ROOT, 'jobseeker.db');

function parseJsonCols(rows) {
  return rows.map((row) => {
    for (const col of Object.keys(row)) {
      const v = row[col];
      if (typeof v === 'string' && v.length > 1 && (v[0] === '{' || v[0] === '[')) {
        try { row[col] = JSON.parse(v); } catch { /* keep raw */ }
      }
    }
    return row;
  });
}

function fail(msg, code = 1) {
  console.error(`[db] ${msg}`);
  process.exit(code);
}

function openDb() {
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  if (!fs.existsSync(SCHEMA_PATH)) fail(`schema not found at ${SCHEMA_PATH}`);
  db.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));
  return db;
}

// --- arg parsing ---
const args = process.argv.slice(2);
const flags = {
  write: args.includes('--write'),
  tables: args.includes('--tables'),
  schema: args.includes('--schema'),
  ping: args.includes('--ping'),
  help: args.includes('-h') || args.includes('--help'),
};
const positional = args.filter((a) => !a.startsWith('-'));

// WITH excluded: CTEs can contain writes. EXPLAIN ANALYZE executes the
// statement. Legit read-only WITH queries still run with --write.
const READ_ONLY_RE = /^\s*(select|show|explain(?!.*\banalyze\b)|values|describe)\b/i;

function usage() {
  console.log(`Usage:
  node scripts/db.js "<sql>"             Run SQL (read-only by default, JSON out)
  node scripts/db.js "<sql>" --write     Run a write (INSERT/UPDATE/DELETE/DDL)
  node scripts/db.js --tables            List tables
  node scripts/db.js --schema <table>    Describe a table
  node scripts/db.js --ping              Check DB (path + sqlite version)
  node scripts/db.js -h|--help           This help`);
}

function main() {
  if (flags.help) {
    usage();
    return;
  }

  let db;
  try {
    db = openDb();
  } catch (e) {
    fail(`Cannot open DB at ${DB_PATH}: ${e.message}`);
  }

  // --ping
  if (flags.ping) {
    const v = db.prepare('SELECT sqlite_version() AS v').get();
    console.log(JSON.stringify({
      ok: true,
      database: DB_PATH,
      engine: `sqlite ${v.v}`,
    }, null, 2));
    db.close();
    return;
  }

  // --tables
  if (flags.tables) {
    const rows = db.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
    ).all();
    console.log(JSON.stringify(rows.map((x) => x.name), null, 2));
    db.close();
    return;
  }

  // --schema <table>
  if (flags.schema) {
    const table = positional[0];
    if (!table) fail('--schema requires a table name');
    const cols = db.prepare(`PRAGMA table_info(${JSON.stringify(table)})`).all();
    console.log(JSON.stringify(cols.map((c) => ({
      column_name: c.name,
      data_type: c.type,
      is_nullable: c.notnull ? 'NO' : 'YES',
      column_default: c.dflt_value,
    })), null, 2));
    db.close();
    return;
  }

  // raw SQL
  const sql = positional[0];
  if (!sql) {
    usage();
    db.close();
    return;
  }

  const normalized = sql.trim().replace(/;$/, '');
  if (normalized.includes(';')) {
    fail('Multi-statement input is not allowed. Run one statement at a time.');
  }
  const isReadOnly = READ_ONLY_RE.test(normalized);
  if (!isReadOnly && !flags.write) {
    fail('Refusing to run a write without --write. Add --write to confirm.');
  }
  if (isReadOnly && flags.write) {
    console.error('[db] note: --write passed for a read-only statement (ignored)');
  }

  try {
    const stmt = db.prepare(normalized);
    const isSelect = isReadOnly;
    if (isSelect) {
      const rows = stmt.all();
      console.log(JSON.stringify(parseJsonCols(rows), null, 2));
    } else {
      const info = stmt.run();
      console.log(JSON.stringify({
        rowCount: info.changes,
        command: normalized.trim().split(/\s+/)[0].toUpperCase(),
        lastInsertRowid: info.lastInsertRowid,
      }, null, 2));
    }
  } catch (e) {
    fail(`Query failed: ${e.message}`);
  } finally {
    db.close();
  }
}

main();
