'use strict';
/**
 * lib/db.js — Shared SQLite access for scripts (Node 26+, node:sqlite).
 *
 * DB file: $JOBSEEKER_DB or <repo>/jobseeker.db. Schema auto-applied on open.
 * Returns a DatabaseSync instance — callers use prepare()/exec() directly.
 * For ad-hoc agent SQL use scripts/db.js (CLI, JSON out, --write gate).
 */
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const REPO_ROOT = path.resolve(__dirname, '..');
const SCHEMA_PATH = path.join(REPO_ROOT, 'schema.sqlite.sql');

let cached = null;

function getDb() {
  if (cached) return cached;
  const dbPath = process.env.JOBSEEKER_DB || path.join(REPO_ROOT, 'jobseeker.db');
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));
  cached = db;
  return db;
}

/** Parse JSON TEXT columns back to objects (Postgres JSONB parity). */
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

module.exports = { getDb, parseJsonCols, REPO_ROOT };
