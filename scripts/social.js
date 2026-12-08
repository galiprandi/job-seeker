/**
 * Reads social data (github_repo_url, docs_url, handles, full_name) from users.data.social.
 * Used by outreach scripts to avoid hardcoding personal data.
 */
const { execSync } = require('child_process');

function getSocial() {
  try {
    const userId = process.env.USER_ID || 1;
    const out = execSync(`node scripts/db.js "SELECT json_extract(data,'$.social') AS social FROM users WHERE id = ${userId}"`, {
      encoding: 'utf8',
      cwd: __dirname + '/..',
      timeout: 10000,
    });
    const rows = JSON.parse(out);
    return rows[0]?.social || {};
  } catch (e) {
    console.error('[getSocial] failed:', (e.stderr || e.message || '').toString().slice(0, 300));
    return {};
  }
}

module.exports = { getSocial };
