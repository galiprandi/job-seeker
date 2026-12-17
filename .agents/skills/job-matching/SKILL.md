---
name: job-matching
description: Evaluate job postings against a candidate profile with an auditable, requirement-level rubric, and keep application pipelines deduplicated. Use when scoring a JD vs CV/profile, deciding fit before applying, auditing why a match scored what it did, or cleaning duplicate company+role entries from an application tracker or queue.
---

# Job Matching

Two jobs: (1) pipeline hygiene — never let the same company+role enter the tracker twice; (2) fit scoring — replace opaque "match: yes/no" with per-requirement evidence so decisions are auditable and reusable.

Adapted from AqionJobCaptainAI (`fitGate.ts`, `dedupeJobs.ts`, `ai.ts`, `insights.ts`).

## Dedupe (always before insert/apply)

Same role reposted on 3 boards is ONE opportunity. Run `scripts/dedupe.mjs` on the batch before writing to the tracker:

```bash
node scripts/dedupe.mjs candidates.json            # stdin or file
node scripts/dedupe.mjs candidates.json --scope platform   # dedupe within each platform only
```

- Key = normalized company + normalized role. Normalization strips legal suffixes (Inc, LLC, S.A.), seniority words (Senior, Lead, Director, VP), punctuation, accents, case.
- First occurrence wins; dropped items are reported with `matchedIndex` so you can merge data (e.g. keep the richest URL/description) instead of losing it.
- Seniority variants of the same role at the same company dedupe together ("Senior X" == "X" == "Lead X") — deliberate: they are the same req family. If a tracker must keep them distinct, pass `--scope reqId` or similar.
- Idempotency: a stable identity key (`source + externalId`, or `company+role` when no external ID exists) should be stored on the record so re-scans upsert instead of duplicating.

## Requirement-level scoring

Never score a JD as a whole. Extract requirements first, then map each to profile evidence.

### Step 1 — extract (agent/LLM)

From the JD text, list every requirement the employer will screen for. Tag each `must` (explicit dealbreaker: required years, must-have tech, location, language, work-auth) or `nice` (preferred, plus-signs). Skip boilerplate.

### Step 2 — map to evidence (agent/LLM)

For each requirement, find evidence in the candidate profile/CV and assign:

- `met` — direct evidence exists (project, job, cert). Quote it in `evidence`.
- `partial` — adjacent evidence (same domain, shorter tenure, analogous stack). Quote it and say what is missing.
- `gap` — nothing in the profile supports it. Do NOT invent or stretch evidence.

Truth rules: never invent experience; "No info" is a valid answer; every met/partial must carry a quotable evidence string so a human can audit.

### Step 3 — score (deterministic)

```bash
node scripts/score.mjs scoring-input.json
```

Input shape:

```json
{
  "requirements": [
    { "text": "5+ yrs distributed systems", "type": "must", "status": "met", "evidence": "Led platform team 2019-2024, 40 svc" },
    { "text": "Kubernetes prod", "type": "must", "status": "partial", "evidence": "Managed EKS for 2 services, no cluster ownership" }
  ],
  "flags": { "salary_ok": true, "geo_ok": false, "visa_ok": null }
}
```

Formula: `score = 0.7 * must_coverage + 0.3 * nice_coverage`, coverage = met·1 + partial·0.5 + gap·0 over total. Output adds per-bucket counts and a `decision_hint` (strong ≥80, good ≥60, partial ≥40, weak <40).

### Step 4 — decide

- Flags (`salary_ok`, `geo_ok`, `visa_ok`) never change the score; they annotate eligibility risks. `false` = likely blocker, verify with the human. `null`/absent = unknown, ask once and persist the answer.
- **Low score is a flag, never an auto-reject.** Borderline cases go to the human with the gap list — the human decides. Auto-applying only on `strong` is the safe default when the candidate granted auto-apply.
- Store the full requirements array on the application record. It powers later aggregation: which skills employers keep demanding vs what the profile covers (skills-gap report), and per-CV-version performance.

## Anti-patterns

- Single opaque score with no evidence trail — unauditable, unfixable.
- Auto-rejecting on score alone — the model misses context (career pivots, adjacent experience).
- Deduping by title only or URL only — reposts change URLs; company+role is the stable identity.
- Tailoring the CV to the JD before scoring — score against the REAL profile or the score lies.
