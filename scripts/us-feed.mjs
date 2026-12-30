// Preview US openings without writing applications or sending profile data.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = (args, input) => JSON.parse(execFileSync(process.execPath, args, {
  cwd: root, input, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
}));

export async function preview(userId, query, limit, request = fetch) {
  if (!Number.isSafeInteger(userId) || userId < 1 || !query?.trim() ||
      !Number.isSafeInteger(limit) || limit < 1 || limit > 500) {
    throw new Error('Usage: node scripts/us-feed.mjs <user-id> "<title words>" <count 1-500>');
  }
  const users = run(['scripts/db.js', 'SELECT id FROM users WHERE id = ' + userId]);
  if (!users.length) throw new Error('Unknown local user ID');
  const prior = run(['scripts/db.js', 'SELECT company, role FROM applications WHERE user_id = ' + userId]);
  const words = query.trim().toLowerCase().split(/\s+/);
  const leads = [];
  let matches = [];
  const cursors = new Set();
  const endpoint = new URL('https://api.thejobsapi.com/v1/demo/jobs');
  endpoint.searchParams.set('limit', '100');
  for (let page = 0; page < 5; page++) {
    const response = await request(endpoint.href, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error('Feed returned HTTP ' + response.status);
    const { jobs, next_cursor: cursor } = await response.json();
    if (!Array.isArray(jobs)) throw new Error('Missing jobs array');
    const previous = leads.length;
    for (const job of jobs) {
      if (!job.organization || !job.title || !/^https?:\/\//i.test(job.url)) continue;
      if (!words.every(word => job.title.toLowerCase().includes(word))) continue;
      leads.push({ company: job.organization, role: job.title, url: job.url, platform: 'thejobsapi' });
    }
    if (leads.length > previous) {
      // The first normalized company/role wins. Only feed records have a URL.
      const input = JSON.stringify([...prior, ...leads]);
      const { kept } = run(['.agents/skills/job-matching/scripts/dedupe.mjs'], input);
      matches = kept.filter(row => row.url).slice(0, limit);
    }
    if (matches.length === limit || !cursor) break;
    if (cursors.has(cursor)) throw new Error('Repeated feed cursor');
    cursors.add(cursor);
    endpoint.searchParams.set('cursor', cursor);
  }
  return matches;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [id, query, count] = process.argv.slice(2);
  try {
    console.log(JSON.stringify(await preview(Number(id), query, Number(count)), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
