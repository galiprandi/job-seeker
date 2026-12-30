import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { preview } from '../scripts/us-feed.mjs';

const dir = mkdtempSync(join(tmpdir(), 'feed-test-'));
const sql = (...args) => JSON.parse(execFileSync(process.execPath, ['scripts/db.js', ...args], { encoding: 'utf8' }));

beforeAll(() => {
  vi.stubEnv('JOBSEEKER_DB', join(dir, 'test.db'));
  sql('--write', "INSERT INTO users(name,email) VALUES ('One','a@example.org'),('Two','b@example.org')");
  sql('--write', "INSERT INTO applications(user_id,company,role,status) VALUES (1,'Example Inc','Engineer','rejected')");
});
afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true });
});

const page = (company, cursor) => Response.json({
  jobs: [{ organization: company, title: 'Engineer', url: 'https://example.org/jobs' }],
  next_cursor: cursor,
});

it('filters prior applications for just this user before limiting results', async () => {
  const request = vi.fn().mockResolvedValueOnce(page('Example', 'two')).mockResolvedValueOnce(page('Other', 'three'));
  const jobs = await preview(1, 'engineer', 1, request);
  expect(jobs.map(job => job.company)).toEqual(['Other']);
  expect(request.mock.calls.map(([url]) => url)).toEqual([
    'https://api.thejobsapi.com/v1/demo/jobs?limit=100',
    'https://api.thejobsapi.com/v1/demo/jobs?limit=100&cursor=two',
  ]);
  expect(await preview(2, 'engineer', 1, async () => page('Example'))).toHaveLength(1);
  expect(sql('SELECT id FROM applications')).toHaveLength(1);
});

it('rejects unknown users before fetching, and stops on rate limits', async () => {
  const request = vi.fn(async () => new Response(null, { status: 429 }));
  await expect(preview(3, 'engineer', 1, request)).rejects.toThrow('Unknown');
  await expect(preview(1, 'engineer', 1, request)).rejects.toThrow('429');
  expect(request).toHaveBeenCalledTimes(1);
});
