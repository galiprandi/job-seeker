#!/usr/bin/env node
// Deterministic fit score from requirement statuses extracted by the agent.
//
// Input JSON (stdin or file argv[2]):
// {
//   "requirements": [
//     { "text": "...", "type": "must" | "nice", "status": "met" | "partial" | "gap", "evidence": "..." }
//   ],
//   "flags": { "salary_ok": true|false|null, "geo_ok": true|false|null, "visa_ok": true|false|null }
// }
//
// Output JSON:
// {
//   "score": 0-100, "must": {met,partial,gap,total,pct}, "nice": {...},
//   "flags": [...], "decision_hint": "strong|good|partial|weak|unknown"
// }
//
// Formula (adapted from AqionJobCaptainAI): score = 70% must-coverage + 30%
// nice-coverage, where coverage = met*1 + partial*0.5 + gap*0 over total.
// Flags never change the score; they annotate eligibility risks for the human.
// A low score is a FLAG, never an auto-reject: the human decides.

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const raw = file
  ? await import('node:fs/promises').then((fs) => fs.readFile(file, 'utf8'))
  : await new Promise((res) => {
      let d = '';
      process.stdin.on('data', (c) => (d += c));
      process.stdin.on('end', () => res(d));
    });

const input = JSON.parse(raw);
const reqs = input.requirements ?? [];
const STATUS_PTS = { met: 1, partial: 0.5, gap: 0 };

function bucket(type) {
  const list = reqs.filter((r) => (r.type ?? 'must') === type);
  const pts = list.reduce((s, r) => s + (STATUS_PTS[r.status] ?? 0), 0);
  return {
    met: list.filter((r) => r.status === 'met').length,
    partial: list.filter((r) => r.status === 'partial').length,
    gap: list.filter((r) => r.status === 'gap').length,
    total: list.length,
    coverage: list.length ? pts / list.length : null,
  };
}

const must = bucket('must');
const nice = bucket('nice');
const flags = [];

for (const [k, label] of [['salary_ok', 'salary'], ['geo_ok', 'geo/location'], ['visa_ok', 'visa/work-auth']]) {
  const v = input.flags?.[k];
  if (v === false) flags.push(`${label}: likely blocker — verify before applying`);
  else if (v == null && input.flags?.[k] === undefined) flags.push(`${label}: unknown — ask candidate`);
}

let score = null;
let decision = 'unknown';
if (must.coverage != null || nice.coverage != null) {
  const m = must.coverage ?? 0;
  const n = nice.coverage ?? 0;
  // weight by whichever buckets exist
  const hasMust = must.coverage != null && must.total > 0;
  const hasNice = nice.coverage != null && nice.total > 0;
  score = Math.round(100 * (hasMust && hasNice ? 0.7 * m + 0.3 * n : hasMust ? m : n));
  decision = score >= 80 ? 'strong' : score >= 60 ? 'good' : score >= 40 ? 'partial' : 'weak';
}

process.stdout.write(JSON.stringify({ score, decision_hint: decision, must, nice, flags, rules: ['low score flags, never auto-rejects', 'partial requires evidence quote from candidate profile', 'unknown flags go to the human, never guessed'] }, null, 2));
