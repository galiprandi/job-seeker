#!/usr/bin/env node
// Dedupe a list of job applications/opportunities by normalized company + role.
//
// Input: JSON array on stdin or file path as argv[2]. Each item must have at
// least `company` and `role` (aliases accepted: title, position, jobTitle for
// role; employer, organization, companyName for company).
//
// Output: JSON { kept: [...], dropped: [{item, matchedIndex, reason}] }.
// First occurrence wins; dropped items report the index of the kept match.
// Use --scope <field> to dedupe within groups of that field instead of globally
// (e.g. --scope platform keeps same role on different platforms separate).
//
// Usage:
//   node dedupe.mjs applications.json
//   cat apps.json | node dedupe.mjs --scope platform

const args = process.argv.slice(2);
const scopeIdx = args.indexOf('--scope');
const scope = scopeIdx >= 0 ? args[scopeIdx + 1] : null;
const file = args.find((a, i) => !a.startsWith('--') && (scopeIdx < 0 || i !== scopeIdx + 1));

const raw = file
  ? await import('node:fs/promises').then((fs) => fs.readFile(file, 'utf8'))
  : await new Promise((res) => {
      let d = '';
      process.stdin.on('data', (c) => (d += c));
      process.stdin.on('end', () => res(d));
    });

const items = JSON.parse(raw);
if (!Array.isArray(items)) throw new Error('input must be a JSON array');

const LEGAL_SUFFIXES = /\b(s\.a\.|s\.a\.s\.|inc\.?|llc\.?|ltd\.?|corp\.?|corporation|gmbh|s\.l\.|s\.r\.l\.|pty|bv|ag)\b/g;
const SENIORITY = /\b(senior|sr\.?|lead|principal|staff|junior|jr\.?|head of|director|vp|vice president|iv|iii|ii|i{1,3}v?|mid[- ]?level)\b/g;

function normCompany(s) {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(LEGAL_SUFFIXES, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function normRole(s) {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(SENIORITY, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function pick(item, keys) {
  for (const k of keys) if (item[k] != null && String(item[k]).trim()) return item[k];
  return '';
}

function keyOf(item) {
  const company = normCompany(pick(item, ['company', 'employer', 'organization', 'companyName']));
  const role = normRole(pick(item, ['role', 'title', 'position', 'jobTitle', 'name']));
  return company && role ? `${company} ${role}` : '';
}

// group -> dedupeKey -> array of {item, index} (collision-safe)
const groups = new Map();
items.forEach((item, i) => {
  const g = scope ? String(item[scope] ?? '') : '';
  const k = keyOf(item) || `__nokey_${i}`;
  if (!groups.has(g)) groups.set(g, new Map());
  const m = groups.get(g);
  if (!m.has(k)) m.set(k, []);
  m.get(k).push({ item, index: i });
});

const kept = [];
const dropped = [];
for (const group of groups.values()) {
  for (const entries of group.values()) {
    const [first, ...rest] = entries;
    kept.push(first.item);
    for (const d of rest) dropped.push({ item: d.item, matchedIndex: first.index, reason: 'duplicate company+role' });
  }
}

kept.sort((a, b) => items.indexOf(a) - items.indexOf(b));

process.stdout.write(
  JSON.stringify(
    { kept, dropped, stats: { input: items.length, kept: kept.length, dropped: dropped.length } },
    null,
    2
  )
);
