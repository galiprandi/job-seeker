# Same-origin Internal API Calls

Use the browser page as the credential boundary. Cookies, localStorage, access tokens, CSRF tokens, and refresh tokens must stay inside the browser. The agent may use credential material transiently in page JavaScript when strictly required, but must never print, copy, save, exfiltrate, or reuse it outside the browser session.

Use this pattern only for the account owner's authorized automation, when the app already uses the same internal API and the UI path is materially slower or less reliable.

## Non-negotiable rules

- Run API calls with `fetch()` inside the site's own page context.
- Prefer cookie-based same-origin requests with `credentials: 'include'`.
- Never return tokens, cookies, authorization headers, storage keys, or storage dumps in `eval` output.
- Never scan, copy, save, or reuse refresh tokens. If the session expires, reload or re-authenticate the browser session.
- Do not build reusable credential-extraction helpers or persist credential material in files, state backups, chat, logs, or shell variables.
- Return only the API response fields needed for the task, capped in size.
- Do not use this pattern for bulk scraping, unsolicited outreach, credential auditing, or access to accounts you do not control.

## Cookie-based same-origin pattern

Most internal APIs already authenticate through the browser session cookie. In that case no token handling is needed:

```bash
node .agents/skills/browser-automation/scripts/browser.js exec eval "(async function(){
  const response = await fetch('/api/endpoint', {
    method: 'GET',
    credentials: 'include',
    headers: { accept: 'application/json' }
  });
  const text = await response.text();
  return JSON.stringify({ status: response.status, body: text.slice(0, 4000) });
})()"
```

The request runs inside the page. Only the API response leaves the browser context.

## CSRF-dependent internal APIs

Some apps require a CSRF header derived from a cookie. Compute it inside the same `eval` and use it immediately. Do not print or store it.

```js
const csrfCookie = document.cookie.split('; ').find(function(c){
  return c.indexOf('JSESSIONID=') === 0;
});
const csrf = csrfCookie ? csrfCookie.split('=')[1].replace(/"/g, '') : '';
const response = await fetch('/internal/api', {
  method: 'POST',
  credentials: 'include',
  headers: {
    'content-type': 'application/json',
    'csrf-token': csrf
  },
  body: JSON.stringify({})
});
```

## Bearer-token apps

Some SPAs use short-lived bearer tokens in memory or storage. Treat those tokens as credentials even when they expire quickly:

- Do not enumerate or dump storage.
- Do not return token values from `eval`.
- Do not save them for later use.
- Do not use refresh tokens outside the browser.
- If a cookie-based request is not sufficient, use the minimum in-page token access required by that app's existing client behavior and consume the token in the same request expression.

If the required token flow is unclear, prefer UI automation or capture the network request shape first. Do not improvise credential extraction.

## Failure handling

- `401` or `403`: stop. Reload the app or re-authenticate through the browser. Do not look for refresh tokens.
- Missing session or unexpected response shape: capture the network request and compare endpoint, headers, and body inside the browser session.
- If a guide documents an endpoint that now fails, update the guide after validating the replacement flow.

## Notes

- Teams v2 encrypts localStorage auth material. Use keyboard automation for Teams; see `sites/teams_com/guide.md`.
- Network captures and auth-state files can contain credentials. Treat them as secrets, minimize their lifetime, and never commit or share them.
