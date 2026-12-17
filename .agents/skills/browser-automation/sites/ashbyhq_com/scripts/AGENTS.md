# Ashby helper snippets

Eval snippets for Ashby job application forms (`jobs.ashbyhq.com`). They are
plain JS IIFEs — run them inside the page via the `browser-automation` skill:

```bash
node <browser-automation>/scripts/browser.js exec eval --json -b "$(base64 -w0 <snippet>.js)" --session <name>
```

Run from the consuming repo root so `browser.js` resolves the right
`agent-browser.json` namespace and browser profile.

## Snippets

| File | Purpose |
|---|---|
| `list-jobs.js` | Extract job links + titles from an Ashby board page |
| `open-application.js` | Click/navigate to the application form for the current job |
| `megafill.js` | Fill name/email/phone/links, yes-no groups, checkboxes, generic textareas |
| `submit-check.js` | Click Submit and report validation errors / completion |

## megafill config

`megafill.js` reads `window.__ASHBY_FILL__` — set it with a prior eval before
running the snippet:

```js
window.__ASHBY_FILL__ = {
  name: 'Jane Doe', email: 'jane@example.com', phone: '+10000000000',
  linkedin: 'https://www.linkedin.com/in/jane', github: '', website: '',
  location: 'Argentina',
  bio: '<short professional bio>',        // default textarea answer
  k8s: '<kubernetes answer>',             // optional overrides
  cloud: '<cloud answer>', links: '<urls answer>', why: '<motivation answer>'
};
```

Unset keys fall back to `__PLACEHOLDER__` tokens — always provide real values.
Never commit personal data to this repo.

## Typical flow

1. `goto https://jobs.ashbyhq.com/<board>`
2. `list-jobs.js` → pick a job URL
3. `goto <job-url>` then `open-application.js`
4. Set `window.__ASHBY_FILL__`, run `megafill.js`
5. Review the form manually for required free-text questions the filler missed
6. `submit-check.js` — watch for reCAPTCHA; never solve it programmatically
