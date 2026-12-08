/**
 * Reads social data (github_repo_url, docs_url, handles, full_name) from users.data.social.
 * Used by outreach scripts to avoid hardcoding personal data.
 */
const { getDb, parseJsonCols } = require('../lib/db');

function getSocial() {
  try {
    const userId = process.env.USER_ID || 1;
    const rows = parseJsonCols(getDb().prepare(
      `SELECT json_extract(data,'$.social') AS social FROM users WHERE id = ?`
    ).all(userId));
    return rows[0]?.social || {};
  } catch (e) {
    console.error('[getSocial] failed:', (e.message || '').toString().slice(0, 300));
    return {};
  }
}

module.exports = { getSocial };
