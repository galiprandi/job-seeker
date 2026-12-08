---
name: gmail
description: Automate Gmail with agent-browser. Covers reading inbox via Atom feed, composing emails (with validated selectors), replying, searching, archiving, labeling, keyboard shortcuts, and bulk delete. Use when checking email, sending messages, managing inbox, or extracting email data. Part of the browser-automation skill.
verified: 2026-09-08
domains:
  - mail.google.com
  - gmail.com
  - inbox.google.com
---

# Gmail Automation

Automate Gmail via `agent-browser` using a mix of UI interactions, keyboard shortcuts, and the Gmail Atom feed for bulk inbox reading.

**Interaction doctrine (semantic-first):** 1) Gmail keyboard shortcuts 2) `find` semantic locators (`find role|text|label <value> <action>`) 3) `snapshot -i` @eN refs 4) `eval` as LAST RESORT — only with exact aria-label/data-testid selectors, never positional ("last visible", `.pop()`).

## Keyboard shortcuts

Gmail has extensive keyboard shortcuts. They work with `node .agents/skills/browser-automation/scripts/browser.js exec press <key>`.

### PREREQUISITE: Enable keyboard shortcuts (per account)

Gmail keyboard shortcuts are **disabled by default**. They must be enabled per account — enabling on one account does NOT enable them on others.

**Enable via UI:**
1. Settings (gear icon) → See all settings → General
2. Scroll to "Keyboard shortcuts" / "Combinaciones de teclas"
3. Select "Keyboard shortcuts on" / "Habilitar combinaciones de teclas"
4. Click "Save Changes" / "Guardar cambios" at the bottom
5. **Reload Gmail** (navigate to `#inbox`) — settings take effect on next page load

**Enable via eval (automated):**
```bash
# Navigate to settings, enable, save, and return to inbox in one flow
node .agents/skills/browser-automation/scripts/browser.js goto "https://mail.google.com/mail/u/0/#settings/general"
node .agents/skills/browser-automation/scripts/browser.js exec eval "(async function(){
  // Wait for settings page to load
  for (let i = 0; i < 30; i++) {
    const radios = document.querySelectorAll('input[type=radio]');
    if (radios.length > 5) break;
    await new Promise(r => setTimeout(r, 300));
  }
  // Find the 'on' radio (not checked) and click it
  const labels = Array.from(document.querySelectorAll('td'));
  const onLabel = labels.find(td => {
    const t = td.textContent.trim();
    return (t === 'Keyboard shortcuts on' || t === 'Habilitar combinaciones de teclas');
  });
  if (onLabel) {
    const radio = onLabel.querySelector('input[type=radio]');
    if (radio && !radio.checked) { radio.click(); }
  }
  // Click Save Changes
  const saveBtn = Array.from(document.querySelectorAll('button')).find(b =>
    b.textContent.includes('Save Changes') || b.textContent.includes('Guardar cambios')
  );
  if (saveBtn) { saveBtn.click(); return 'saved'; }
  return 'save_not_found';
})()"
# Wait for navigation back to inbox
node .agents/skills/browser-automation/scripts/browser.js exec eval "(async function(){
  for (let i = 0; i < 30; i++) {
    if (location.hash.includes('#inbox')) return 'inbox';
    await new Promise(r => setTimeout(r, 300));
  }
  return 'timeout';
})()"
```

**Verify shortcuts are enabled:**
```bash
# Press ? (Shift+/) — should open keyboard shortcuts help dialog
node .agents/skills/browser-automation/scripts/browser.js exec press "Shift+/"
node .agents/skills/browser-automation/scripts/browser.js exec eval "(function(){
  const dialog = document.querySelector('[role=dialog]');
  if (dialog && dialog.innerText.toLowerCase().includes('shortcut')) return 'enabled';
  return 'not_enabled_or_no_dialog';
})()"
```

### CRITICAL: Focus requirement before shortcuts

Gmail ignores ALL keyboard shortcuts when an `INPUT`, `TEXTAREA`, or `contenteditable` element has focus. This is the #1 reason shortcuts appear to "not work."

**Before pressing any shortcut key, blur the active element and focus the body:**
```bash
node .agents/skills/browser-automation/scripts/browser.js exec eval "(function(){
  if (document.activeElement && ['INPUT','TEXTAREA'].includes(document.activeElement.tagName)) {
    document.activeElement.blur();
  }
  document.body.focus();
  return 'body_focused';
})()"
```

**Symptom:** You press `j` but no email row gets selected. Check `document.activeElement.tagName` — if it's `INPUT`, shortcuts won't fire.

### CRITICAL: Two-key sequences must use `batch`

Gmail two-key shortcuts (`g` then `i`, etc.) are **key sequences, not chords**. In agent-browser `press "g+i"` presses g and i SIMULTANEOUSLY (a chord) — wrong. Two separate `exec press` calls also risk exceeding Gmail's ~1s sequence window due to process-spawn latency.

**CORRECT — send both presses inside ONE `batch` call** (back-to-back daemon commands, minimal latency):
```bash
node .agents/skills/browser-automation/scripts/browser.js exec batch "press g" "press i"   # Go to Inbox
node .agents/skills/browser-automation/scripts/browser.js exec batch "press g" "press t"   # Go to Sent
node .agents/skills/browser-automation/scripts/browser.js exec batch "press g" "press s"   # Go to Starred
node .agents/skills/browser-automation/scripts/browser.js exec batch "press g" "press a"   # Go to All Mail
```

**WRONG:**
```bash
node .agents/skills/browser-automation/scripts/browser.js exec press "g+i"   # chord: presses both at once, nothing happens
node .agents/skills/browser-automation/scripts/browser.js exec press g       # separate calls risk missing the sequence window
node .agents/skills/browser-automation/scripts/browser.js exec press i
```

### Navigation

| Shortcut | Action | Notation |
|---|---|---|
| `g` then `i` | Go to Inbox | `batch "press g" "press i"` |
| `g` then `s` | Go to Starred | `batch "press g" "press s"` |
| `g` then `t` | Go to Sent | `batch "press g" "press t"` |
| `g` then `d` | Go to Drafts | `batch "press g" "press d"` |
| `g` then `a` | Go to All Mail | `batch "press g" "press a"` |
| `g` then `l` | Go to Label (opens label picker) | `batch "press g" "press l"` |

### Email actions

| Shortcut | Action |
|---|---|
| `c` | Compose new email |
| `x` | Select email (checkbox) |
| `e` | Archive selected email |
| `#` | Delete selected email |
| `s` | Star/unstar email |
| `l` | Apply label (opens label menu) |
| `v` | Move to label (opens label menu) |
| `r` | Reply to email |
| `a` | Reply all |
| `f` | Forward email |
| `m` | Mute thread |
| `z` | Undo last action |
| `Shift+I` | Mark as read |
| `Shift+U` | Mark as unread |
| `/` | Search mail |
| `Shift+/` | Show keyboard shortcut help |

### Composition shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+Enter` / `⌘+Enter` | Send email |
| `Ctrl+Shift+C` / `⌘+Shift+C` | Add CC |
| `Ctrl+Shift+B` / `⌘+Shift+B` | Add BCC |
| `Ctrl+K` / `⌘+K` | Insert link |

### Thread navigation

| Shortcut | Action |
|---|---|
| `j` | Next email (older) |
| `k` | Previous email (newer) |
| `Enter` | Open email |
| `u` | Back to inbox from email view |

### Usage with agent-browser

```bash
# IMPORTANT: Blur any focused input before pressing shortcuts
node .agents/skills/browser-automation/scripts/browser.js exec eval "(function(){document.activeElement?.blur();document.body.focus();return 'ok';})()"

# Select first email, then archive it
node .agents/skills/browser-automation/scripts/browser.js exec press j
node .agents/skills/browser-automation/scripts/browser.js exec press x
node .agents/skills/browser-automation/scripts/browser.js exec press e

# Go to inbox (two-key sequence — MUST use batch, see above)
node .agents/skills/browser-automation/scripts/browser.js exec batch "press g" "press i"

# Go to sent mail
node .agents/skills/browser-automation/scripts/browser.js exec batch "press g" "press t"
```

## Setup

```bash
# Open Gmail (headed is the default; also used for login)
node .agents/skills/browser-automation/scripts/browser.js open "https://mail.google.com" --headed

# If login needed: user logs in manually, then save state inside the credential perimeter
node .agents/skills/browser-automation/scripts/browser.js save-state .browser-profile/auth-state.json
node .agents/skills/browser-automation/scripts/browser.js close

# Next sessions: open + load state, cookies already persisted
node .agents/skills/browser-automation/scripts/browser.js open "https://mail.google.com"
node .agents/skills/browser-automation/scripts/browser.js load-state .browser-profile/auth-state.json
```

## Reading inbox

### Atom feed (PREFERRED for bulk inbox reading)

One HTTP call returns unread inbox emails with title, sender, email, and summary. No UI navigation needed.

```bash
node .agents/skills/browser-automation/scripts/browser.js exec eval "(async()=>{var r=await fetch('https://mail.google.com/mail/feed/atom');var t=await r.text();return t.substring(0,2000)})()"
```

Returns XML Atom feed containing:
- `<fullcount>` — number of unread emails
- `<entry>` per email with `<title>`, `<author><name>`, `<author><email>`, `<summary>`, `<modified>`

**Parse the feed:**
```bash
node .agents/skills/browser-automation/scripts/browser.js exec eval "(async()=>{
  var r=await fetch('https://mail.google.com/mail/feed/atom');
  var t=await r.text();
  // TrustedHTML blocks DOMParser on Gmail — parse with regex instead
  var pick=(x,tag)=>{var m=x.match(new RegExp('<'+tag+'[^>]*>([\\s\\S]*?)<\\/'+tag+'>')); return m?m[1].trim():''};
  var out=[...t.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(m=>{var e=m[1]; return {
    title:pick(e,'title'), from:pick(e,'name'), email:pick(e,'email'),
    summary:pick(e,'summary').substring(0,150), modified:pick(e,'modified')
  }});
  return JSON.stringify(out);
})()"
```

**Feed endpoints:**
- `https://mail.google.com/mail/feed/atom` — unread inbox
- `https://mail.google.com/mail/feed/atom/unread` — unread only
- `https://mail.google.com/mail/feed/atom/<label>` — emails with a specific label (e.g. `job-alerts`)

**Limitation:** The Atom feed only returns unread emails (max 20). For read emails or full content, use the UI.

**Quick unread count:**
```bash
node .agents/skills/browser-automation/scripts/browser.js exec eval "(async()=>{var r=await fetch('https://mail.google.com/mail/feed/atom');var t=await r.text();var m=t.match(/<fullcount>(\d+)<\/fullcount>/);return m?m[1]+' unread':'error'})()"
```

### UI: list conversations

Use `#all` instead of `#inbox` — the inbox primary tab is nearly empty (Gmail splits into categories).

```
URL: https://mail.google.com/mail/u/0/#all
Row selector: tr.zA (read), tr.zE (unread)
Fields: .yW .zF or .yW span[email] for sender, .bog for subject, .xW.xY span[title] for date, .y2 for snippet
```

```bash
node .agents/skills/browser-automation/scripts/browser.js goto "https://mail.google.com/mail/u/0/#all"
# Wait for rows to load (in-page polling, see Browser Automation Rule 2)
node .agents/skills/browser-automation/scripts/browser.js exec eval "(async function(){
  for (let i = 0; i < 50; i++) {
    if (document.querySelectorAll('tr.zA').length > 5) return 'ready';
    await new Promise(r => setTimeout(r, 200));
  }
  return 'timeout';
})()"

# Extract emails
node .agents/skills/browser-automation/scripts/browser.js exec eval "(function(){
  const rows = document.querySelectorAll('tr.zA');
  return JSON.stringify(Array.from(rows).slice(0, 20).map(r => ({
    from: r.querySelector('.yW .zF, .yW span[email]')?.getAttribute('email') || '',
    name: r.querySelector('.yW .zF, .yW span[email]')?.getAttribute('name') || '',
    subject: r.querySelector('.bog')?.textContent || '',
    date: r.querySelector('.xW.xY span[title]')?.getAttribute('title') || '',
    unread: r.classList.contains('zE'),
    snippet: r.querySelector('.y2')?.textContent || '',
  })));
})()"
```

### UI: read a specific label

```
URL: https://mail.google.com/mail/u/0/#label/Job%20Alerts
Note: display name "Job Alerts" (space), URL uses %20
```

```bash
node .agents/skills/browser-automation/scripts/browser.js goto "https://mail.google.com/mail/u/0/#label/Job%20Alerts"
node .agents/skills/browser-automation/scripts/browser.js exec eval "(async function(){
  for (let i = 0; i < 40; i++) {
    const main = document.querySelector('div[role=main]');
    if (main && (main.innerText.includes('Job Alerts') || document.querySelectorAll('tr.zA').length > 0)) return 'ready';
    await new Promise(r => setTimeout(r, 200));
  }
  return 'timeout';
})()"

node .agents/skills/browser-automation/scripts/browser.js exec eval "(function(){
  const rows = document.querySelectorAll('tr.zA');
  if (rows.length === 0) return JSON.stringify({ empty: true, count: 0 });
  return JSON.stringify({
    empty: false,
    count: rows.length,
    emails: Array.from(rows).slice(0, 20).map(r => ({
      from: r.querySelector('.yW .zF, .yW span[email]')?.getAttribute('email') || '',
      subject: r.querySelector('.bog')?.textContent || '',
      date: r.querySelector('.xW.xY span[title]')?.getAttribute('title') || '',
    })),
  });
})()"
```

### UI: open a specific email

```bash
# Navigate by URL (requires thread ID)
node .agents/skills/browser-automation/scripts/browser.js goto "https://mail.google.com/mail/u/0/#inbox/<threadId>"
```

Or click an email row from the inbox list. Prefer a semantic ref first (`exec snapshot -i` then `exec click @eN` on the row, or `exec find text "<subject>" click`); use eval only as fallback:

```bash
node .agents/skills/browser-automation/scripts/browser.js exec eval "(function(){
  const rows = document.querySelectorAll('tr.zA');
  if (rows.length > 0) { rows[0].click(); return 'clicked'; }
  return 'not_found';
})()"
```

### UI: read email content

When an email is open, the content is in `[role="main"]`:

```bash
node .agents/skills/browser-automation/scripts/browser.js exec eval "(async function(){
  await new Promise(r=>setTimeout(r,2000));
  const body = document.querySelector('[role=main]');
  if (body) return body.innerText.substring(0, 3000);
  return 'no body';
})()"
```

**Note:** Row selector `tr` works without classes too — `tr.zA` (read) and `tr.zE` (unread) are more specific, but plain `tr` with an `innerText.length` filter is useful when classes haven't loaded yet.

## Archiving emails

### Single email (PREFERRED: keyboard shortcut)

The fastest way to archive is the `e` key. Select the email first with `x`, or have it open:

```bash
# If email is open in reading pane, just press e
node .agents/skills/browser-automation/scripts/browser.js exec press e

# Or select from list then archive
node .agents/skills/browser-automation/scripts/browser.js exec press x
node .agents/skills/browser-automation/scripts/browser.js exec press e
```

### Bulk archive

Select multiple checkboxes then press `e`:

```bash
node .agents/skills/browser-automation/scripts/browser.js exec eval "(function(){
  const rows = document.querySelectorAll('tr');
  const targets = ['sender1', 'sender2', 'sender3'];
  let clicked = 0;
  for (const t of targets) {
    const row = Array.from(rows).find(r => r.innerText.includes(t));
    if (row) {
      const cb = row.querySelector('[role=checkbox]');
      if (cb && cb.getAttribute('aria-checked') !== 'true') { cb.click(); clicked++; }
    }
  }
  return 'selected ' + clicked;
})()"

# Then archive all selected
node .agents/skills/browser-automation/scripts/browser.js exec press e
```

### Archive via button (fallback)

If keyboard shortcuts don't work, find the archive button:

```bash
node .agents/skills/browser-automation/scripts/browser.js exec eval "(function(){
  const btn = document.querySelector('div[role=button][aria-label*=\"Archivar\"], div[role=button][aria-label*=\"Archive\"]');
  if (btn) { btn.click(); return 'archived'; }
  return 'not_found';
})()"
```

## Unsubscribing

Gmail shows a native "Darse de baja" / "Unsubscribe" link next to the sender for supported senders.

```bash
# 1. Open the email
# 2. Click the "Darse de baja" / "Unsubscribe" span next to sender
node .agents/skills/browser-automation/scripts/browser.js exec eval "(function(){
  const span = Array.from(document.querySelectorAll('span')).find(s =>
    s.offsetParent !== null && (s.textContent.trim() === 'Darse de baja' || s.textContent.trim() === 'Unsubscribe')
  );
  if (span) { span.click(); return 'clicked'; }
  return 'not_found';
})()"

# 3. Wait for confirmation dialog
node .agents/skills/browser-automation/scripts/browser.js exec eval "(async function(){
  for (let i = 0; i < 25; i++) {
    const dialog = document.querySelector('[role=dialog]');
    if (dialog && (dialog.innerText.includes('Anular suscripción') || dialog.innerText.includes('Unsubscribe'))) return 'dialog_ready';
    await new Promise(r => setTimeout(r, 200));
  }
  return 'timeout';
})()"

# 4. Click confirm button in dialog
node .agents/skills/browser-automation/scripts/browser.js exec eval "(function(){
  const btns = Array.from(document.querySelectorAll('button')).filter(b =>
    b.offsetParent !== null && (b.textContent.includes('Anular suscripción') || b.textContent.includes('Unsubscribe'))
  );
  if (btns.length > 0) { btns[btns.length - 1].click(); return 'confirmed'; }
  return 'not_found';
})()"
```

**Verification:** After confirming, Gmail shows "Te has dado de baja de..." / "You've unsubscribed from..." near the sender name.

## Composing emails (validated empirically 2026-08-10)

Gmail compose is **NOT** an iframe. It is `div[role=dialog]` in the main document, so `agent-browser` can access all elements directly.

### Compose selectors (Spanish UI, English equivalents noted)

| Field | Selector | Notes |
|---|---|---|
| To (recipients) | `input[role=combobox][aria-label="Destinatarios"]` | English: `aria-label="To"` |
| Subject | `input[aria-label="Asunto"]` | English: `aria-label="Subject"` |
| Body | `textarea[aria-label="Cuerpo del mensaje"]` | English: `aria-label="Message body"`. NOT a contenteditable div |
| Send button | `div[role=button][aria-label*="Enviar"]` | English: `aria-label*="Send"` |

**⚠️ Gemini editor trap (validated 2026-10-05):** Gmail now renders TWO `div[contenteditable=true]` areas — the real body `aria-label="Cuerpo del mensaje"` AND a Gemini helper `aria-label="Describe tu mensaje"` (English: `"Message body"` and `"Describe your message"`). The body may be a `textarea` OR a `contenteditable` div depending on compose mode — select by `aria-label`, never "the last visible contenteditable" or `.pop()` on all contenteditables: that grabs the Gemini box, the text appears on screen, and **the email goes out blank** (verified by self-send). Always filter on the body label:

```js
document.querySelector('textarea[aria-label="Cuerpo del mensaje"], div[contenteditable=true][aria-label="Cuerpo del mensaje"], div[contenteditable=true][aria-label="Message body"]')
```

Same trap in **inline replies** (the reply draft at thread bottom has the same pair of editors).

**✅ Keyboard-first compose (PREFERRED — no selectors, immune to the Gemini trap):** `press c` opens compose with focus already on **To** → `keyboard type` the address → `Enter` confirms the chip → `Tab` to Subject → `keyboard type` → `Tab` to body → `keyboard type` → `press "Control+Enter"` sends. Same for replies: `press r` inside a thread opens the reply editor with focus on the body. Zero DOM selectors needed. (`keyboard type` sends real keystrokes to the focused element — there is no `exec type`.)

### Open compose dialog

```bash
# Method 1: Keyboard shortcut 'c' opens compose
node .agents/skills/browser-automation/scripts/browser.js exec press c
```

Or click the "Compose" / "Redactar" button via eval:

```bash
node .agents/skills/browser-automation/scripts/browser.js exec eval "(function(){
  const btns = document.querySelectorAll('div[role=button], button');
  for (const b of btns) {
    const label = b.getAttribute('aria-label') || b.textContent || '';
    if (label.includes('Redactar') || label.includes('Compose')) { b.click(); return 'clicked'; }
  }
  return 'not_found';
})()"
```

### Fill compose fields (CRITICAL: use native value setter)

React-controlled inputs don't react to `.value = "..."` alone. You must use the native setter and dispatch an `input` event.

**To (recipients):**
```bash
node .agents/skills/browser-automation/scripts/browser.js exec eval "(function(){
  const toInput = document.querySelector('input[role=combobox][aria-label=\"Destinatarios\"], input[role=combobox][aria-label=\"To\"]');
  if (!toInput) return 'to_not_found';
  const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  nativeSetter.call(toInput, 'RECIPIENT_EMAIL');
  toInput.dispatchEvent(new Event('input', { bubbles: true }));
  toInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  return 'to_set';
})()"
```

**Subject:** (same native setter pattern)
```bash
node .agents/skills/browser-automation/scripts/browser.js exec eval "(function(){
  const el = document.querySelector('input[aria-label=\"Asunto\"], input[aria-label=\"Subject\"]');
  if (!el) return 'subject_not_found';
  const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  nativeSetter.call(el, 'YOUR SUBJECT');
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return 'subject_set';
})()"
```

**Body:** (textarea, use HTMLTextAreaElement setter)
```bash
node .agents/skills/browser-automation/scripts/browser.js exec eval "(function(){
  const el = document.querySelector('textarea[aria-label=\"Cuerpo del mensaje\"], textarea[aria-label=\"Message body\"]');
  if (!el) return 'body_not_found';
  const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
  nativeSetter.call(el, 'YOUR BODY TEXT');
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return 'body_set';
})()"
```

### Send email (mousedown -> click -> mouseup sequence)

Plain `.click()` is unreliable for the Send button. Use the event sequence:

```bash
node .agents/skills/browser-automation/scripts/browser.js exec eval "(function(){
  const btn = document.querySelector('div[role=button][aria-label*=\"Enviar\"], div[role=button][aria-label*=\"Send\"]');
  if (!btn) return 'send_not_found';
  btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  return 'sent';
})()"
```

### Verify BEFORE send (non-negotiable)

Before pressing `Control+Enter` or clicking "Enviar", ALWAYS read back the real body field and confirm it contains the intended text — catching an empty body costs one eval; sending a blank email to a human is irreversible (happened 2026-10-05: text was pasted into the Gemini decoy editor, two blank emails went out).

```bash
node .agents/skills/browser-automation/scripts/browser.js exec eval "(function(){
  const b = document.querySelector('textarea[aria-label=\"Cuerpo del mensaje\"], div[contenteditable=true][aria-label=\"Cuerpo del mensaje\"], textarea[aria-label=\"Message body\"], div[contenteditable=true][aria-label=\"Message body\"]');
  return b ? 'BODY[' + (b.value || b.innerText).length + ']: ' + (b.value || b.innerText).substring(0,120) : 'NO_BODY_FIELD';
})()"
```

If the output shows `BODY[0]` or `NO_BODY_FIELD`, do NOT send — fix the compose first.

### Verify send

Wait for the toast "Mensaje enviado" (English: "Message sent"):

```bash
node .agents/skills/browser-automation/scripts/browser.js exec eval "(async function(){
  for (let i = 0; i < 50; i++) {
    const alerts = document.querySelectorAll('div[role=alert], span[role=alert]');
    for (const a of alerts) {
      if (a.textContent.includes('enviado') || a.textContent.includes('sent')) return 'verified';
    }
    await new Promise(r => setTimeout(r, 200));
  }
  return 'timeout';
})()"
```

### Compose field reference

| Field | Element type | How to fill | aria-label (ES/EN) |
|---|---|---|---|
| To (recipient) | input (combobox) | eval + native setter + Enter | Destinatarios / To |
| Cc | input (dynamic) | eval + native setter | CC / Cc |
| Bcc | input (dynamic) | eval + native setter | CCO / Bcc |
| Subject | input | eval + native setter | Asunto / Subject |
| Body | textarea | eval + native setter | Cuerpo del mensaje / Message Body |

**Cc/Bcc fields are hidden by default.** Click the "Cc/Bcc" labels in the compose dialog to reveal them.

### Schedule send (programar envío)

Gmail's native schedule send is preferable to SMTP + cron/sleep because it survives session disconnects and is visible in the "Programados" (Scheduled) folder.

**Flow:**

1. Compose the email as usual (fill To, Subject, Body)
2. Click "Más opciones de envío" button (next to "Enviar")
3. A menu appears with `[role=menuitem]` containing "Programar envío" / "Schedule send"
4. Click that menuitem -> a schedule dialog opens with preset options:
   - "Mañana por la mañana" (Tomorrow morning, 8:00)
   - "Mañana por la tarde" (Tomorrow afternoon, 13:00)
   - "El lunes por la mañana" (Monday morning, 8:00)
   - "Elegir fecha y hora" (Pick date and time)
5. For custom time, click "Elegir fecha y hora" -> dialog with `textbox "Fecha"` and `textbox "Hora"` appears
6. Fill the date and time inputs, then click "Programar envío" button to confirm

**Selectors (Spanish UI, English equivalents noted):**

| Field | Selector | Notes |
|---|---|---|
| More send options | `button` matching text "Más opciones de envío" | English: "More send options" |
| Schedule send menuitem | `[role=menuitem]` matching text "Programar envío" | English: "Schedule send" |
| Pick date/time link | text "Elegir fecha y hora" | English: "Pick date & time" |
| Date input | `textbox "Fecha"` | English: `textbox "Date"` |
| Time input | `textbox "Hora"` | English: `textbox "Time"` |
| Confirm schedule | `button "Programar envío"` | English: `button "Schedule send"` |

**Key learnings:**

- The "Más opciones de envío" button may need a direct `click` via ref (not eval dispatchEvent). The menu appears as `[role=menu]` with `[role=menuitem]` children.
- The time input accepts formats like "8:30" or "08:30". Use `fill` with the ref, or eval with native setter + `input` event + Enter keypress.
- After scheduling, the email moves to the "Programados" folder (sidebar label "Programados" with count). Verify by navigating to `#scheduled` and checking the email appears with "Programado para enviarse" text.
- The preset options (Mañana 8:00, etc.) are quick but fixed times. For arbitrary times like 8:30, must use "Elegir fecha y hora".
- The schedule dialog may close if the time input loses focus. Fill time last, then immediately click the confirm button.

**Verification:**

```bash
# Navigate to Scheduled folder
node .agents/skills/browser-automation/scripts/browser.js goto "https://mail.google.com/mail/u/0/#scheduled"

# Check the scheduled email appears
node .agents/skills/browser-automation/scripts/browser.js exec eval "(async function(){
  await new Promise(r=>setTimeout(r,3000));
  var body=document.body.innerText;
  if(body.match(/Programado para enviarse/i)) return 'verified';
  return 'not_found';
})()"
```

**When to use schedule send vs SMTP:**

| Scenario | Method |
|---|---|
| Send immediately | SMTP (`scripts/send-email.js`) — faster, no browser needed |
| Schedule for later | Gmail native schedule send — survives disconnects, visible in UI |
| Schedule via SMTP | `at`/`sleep` + SMTP — works but fragile, dies if session closes |

## Replying to emails (DIFFERENT from compose)

Reply is different from compose. The reply body **IS** a contenteditable div (unlike compose which uses a textarea).

### Reply selectors

| Field | Selector | Notes |
|---|---|---|
| Reply button | `button[aria-label="Responder"]` | English: `aria-label="Reply"` |
| Reply body | `div[contenteditable=true]` | IS contenteditable (different from compose) |
| Reply Send | `div[role=button][aria-label="Enviar y archivar"]` | English: `aria-label="Send & archive"`. Different from compose Send |

```bash
# 1. Click Reply button
node .agents/skills/browser-automation/scripts/browser.js exec eval "(function(){
  const btn = document.querySelector('button[aria-label=\"Responder\"], button[aria-label=\"Reply\"]');
  if (!btn) return 'reply_not_found';
  btn.click();
  return 'reply_clicked';
})()"

# 2. Wait for contenteditable body to appear
node .agents/skills/browser-automation/scripts/browser.js exec eval "(async function(){
  for (let i = 0; i < 25; i++) {
    if (document.querySelector('div[contenteditable=true]')) return 'ready';
    await new Promise(r => setTimeout(r, 200));
  }
  return 'timeout';
})()"

# 3. Fill reply body (contenteditable, use innerText + InputEvent)
node .agents/skills/browser-automation/scripts/browser.js exec eval "(function(){
  const el = document.querySelector('div[contenteditable=true]');
  if (!el) return 'body_not_found';
  el.focus();
  el.innerText = 'YOUR REPLY TEXT';
  el.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'YOUR REPLY TEXT' }));
  return 'body_set';
})()"

# 4. Send reply (different aria-label from compose!)
node .agents/skills/browser-automation/scripts/browser.js exec eval "(function(){
  const btn = document.querySelector('div[role=button][aria-label=\"Enviar y archivar\"], div[role=button][aria-label=\"Send & archive\"]');
  if (!btn) return 'send_not_found';
  btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  return 'sent';
})()"
```

## Search

### Search bar

```bash
# Locate the search box semantically: find by role/label, or snapshot -i for an @eN ref
node .agents/skills/browser-automation/scripts/browser.js exec find combobox "Buscar en el correo" fill "from:linkedin.com subject:job"   # EN: "Search mail"
# Alternative: exec snapshot -i  →  exec fill @eN "from:linkedin.com subject:job"
# fill APPENDS — clear first with press "Control+a" if the box already has text
node .agents/skills/browser-automation/scripts/browser.js exec press "Control+a"
node .agents/skills/browser-automation/scripts/browser.js exec press Enter
```

### Search operators (work in the search bar)

| Operator | Example | What it does |
|---|---|---|
| `from:` | `from:recruiter@company.com` | Emails from sender |
| `to:` | `to:candidate@gmail.com` | Emails to recipient |
| `subject:` | `subject:interview` | Subject contains text |
| `has:attachment` | `from:hr has:attachment` | Emails with attachments |
| `label:` | `label:job-alerts` | Emails with label |
| `is:unread` | `is:unread from:linkedin` | Unread emails |
| `is:starred` | `is:starred` | Starred emails |
| `after:` / `before:` | `after:2026/01/01 before:2026/08/01` | Date range |
| `older_than:` | `older_than:7d` | Older than N days (d/m/y) |
| `newer_than:` | `newer_than:1d` | Newer than N days |
| `filename:` | `filename:pdf` | Attachments of type |
| `OR` | `from:a.com OR from:b.com` | Boolean OR |
| `-` | `from:linkedin -subject:promotion` | Exclude |

### Navigate to label/folder by URL

```bash
node .agents/skills/browser-automation/scripts/browser.js goto "https://mail.google.com/mail/u/0/#label/job-alerts"
node .agents/skills/browser-automation/scripts/browser.js goto "https://mail.google.com/mail/u/0/#starred"
node .agents/skills/browser-automation/scripts/browser.js goto "https://mail.google.com/mail/u/0/#sent"
node .agents/skills/browser-automation/scripts/browser.js goto "https://mail.google.com/mail/u/0/#drafts"
node .agents/skills/browser-automation/scripts/browser.js goto "https://mail.google.com/mail/u/0/#all"
```

## Delete emails (trash)

The delete button is `div.nX` with `aria-label="Eliminar"` (Spanish) or `aria-label="Delete"` (English). Simple click doesn't always work. Use mousedown -> click -> mouseup sequence.

```bash
# 1. Navigate to search results or label
node .agents/skills/browser-automation/scripts/browser.js goto "https://mail.google.com/mail/u/0/#search/$(python3 -c 'import urllib.parse; print(urllib.parse.quote("from:linkedin.com"))')"

# 2. Wait for rows
node .agents/skills/browser-automation/scripts/browser.js exec eval "(async function(){
  for (let i = 0; i < 50; i++) {
    if (document.querySelectorAll('tr.zA').length > 0) return 'ready';
    await new Promise(r => setTimeout(r, 200));
  }
  return 'timeout';
})()"

# 3. Select all
node .agents/skills/browser-automation/scripts/browser.js exec eval "(function(){
  const cb = document.querySelector('div[role=\"checkbox\"]');
  if (cb) { cb.click(); return 'selected'; }
  return 'not_found';
})()"

# 4. Click "select all that match" if it appears
node .agents/skills/browser-automation/scripts/browser.js exec eval "(function(){
  const links = document.querySelectorAll('a, span');
  for (const l of links) {
    if (l.textContent.includes('Seleccionar todas') || l.textContent.includes('Select all')) {
      l.click(); return 'clicked';
    }
  }
  return 'not_found';
})()"

# 5. Delete with proper event sequence
node .agents/skills/browser-automation/scripts/browser.js exec eval "(function(){
  const btn = document.querySelector('div.nX[aria-label=\"Eliminar\"], div.nX[aria-label=\"Delete\"]');
  if (!btn) return 'not_found';
  btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  return 'deleted';
})()"
```

## SMTP alternative (no browser needed)

For sending emails, SMTP via nodemailer is more reliable and faster than browser automation. Use the browser only when SMTP is not available or when you need to attach files from the browser session.

```javascript
// send-email.js (minimal SMTP example)
const nodemailer = require('nodemailer');
const transporter = nodemailer.createTransport({
  host: 'smtp.gmail.com',
  port: 465,
  secure: true,
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
});
await transporter.sendMail({
  from: 'you@example.com',
  to: 'recipient@example.com',
  subject: 'Subject',
  text: 'Body',
  attachments: [{ filename: 'cv.pdf', path: '/path/to/cv.pdf' }],
});
```

Requires an app password (not your regular password). Generate at https://myaccount.google.com/apppasswords.

## Tips

### Gmail loads slowly — always wait

Gmail is a heavy SPA. After `goto` or any navigation, use in-page polling (Browser Automation Rule 2):

```bash
node .agents/skills/browser-automation/scripts/browser.js goto "https://mail.google.com/mail/u/0/#inbox"
node .agents/skills/browser-automation/scripts/browser.js exec eval "(async function(){
  for (let i = 0; i < 50; i++) {
    if (document.querySelectorAll('tr.zA').length > 0) return 'ready';
    await new Promise(r => setTimeout(r, 200));
  }
  return 'timeout';
})()"
```

### The compose "To" field is tricky

The "To" field is a custom component that:
1. Has language-dependent aria-label (`Destinatarios` / `To`)
2. Is a React-controlled input (needs native value setter, not just `.value =`)
3. Requires pressing Enter after setting the value to confirm the recipient

### Use Atom feed for quick inbox checks

Don't navigate the UI just to check if there are new emails:

```bash
node .agents/skills/browser-automation/scripts/browser.js exec eval "(async()=>{var r=await fetch('https://mail.google.com/mail/feed/atom');var t=await r.text();var m=t.match(/<fullcount>(\d+)<\/fullcount>/);return m?m[1]+' unread':'error'})()"
```

### Multiple Gmail accounts

Gmail supports multiple accounts in the same browser. The URL pattern includes the account index:
- `mail.google.com/mail/u/0/` — first account
- `mail.google.com/mail/u/1/` — second account

## Downloading attachments (validated 2026-12-02)

Canonical path: use Gmail's real **Download all attachments** control and the wrapper's managed download command. This produces one ZIP in `<repo>/downloads/`. Do not use `fetch()`, attachment URLs, base64, or ad-hoc synthetic links.

Even when only one attachment is needed, use the all-attachments ZIP and extract/select locally. Individual attachment controls may open a preview instead of downloading.

1. Open the message.
2. Take a fresh interactive snapshot and locate **"Descargar todos los archivos adjuntos"** / **"Download all attachments"**.
3. Download with the wrapper:

```bash
node .agents/skills/browser-automation/scripts/browser.js download "@eN" "attachments.zip"
```

4. Use the ZIP only after the command exits successfully. The wrapper verifies that the file exists and is non-empty. Extract or inspect it locally with normal shell tools.

If the control is absent or the command fails, stop and report the exact error. Do not fall back to `fetch()` or synthetic links.

## Anti-patterns

- **Don't** navigate the UI just to check unread count — use the Atom feed
- **Don't** try to fill the "To" field with `.value =` alone — use the native value setter
- **Don't** use plain `.click()` for the Send button — use mousedown -> click -> mouseup
- **Don't** confuse compose (textarea body) with reply (contenteditable body) — they use different selectors
- **Don't** use `keyboard type` for long multiline body text — use `fill @eN` or eval with native setter
- **Don't** navigate to `#inbox` expecting all emails — Gmail splits into categories, use `#all`
- **Don't** archive emails without explicit user confirmation — always ask first
- **Don't** download attachments with `fetch()`, attachment URLs, base64, or synthetic links — use only the managed download flow above

## Compose via URL params + attachment upload (validated 2026-11-14)

**Opening a prefilled compose:** navigating to
`https://mail.google.com/mail/?view=cm&fs=1&to=<email>&su=<urlencoded subject>`
opens a full-screen compose dialog with To and Subject already filled — no need
to click "Redactar" or fill recipients manually.

**Body fill — `insertText` is the reliable path.** `fill`/`type` on snapshot
refs for the body (`div[aria-label*="Cuerpo"]` / `"Message body"`) intermittently
returns `Unknown ref` depending on backend/tab state. The dependable fallback:

```js
// exec eval — focus + insertText on the REAL body (aria-label filter avoids
// the Gemini "Describe tu mensaje" decoy — see Gemini editor trap above)
const ed = document.querySelector('div[aria-label*="Cuerpo"], div[contenteditable=true][aria-label*="Message body"]');
ed.focus();
document.execCommand('insertText', false, 'your text here');
// verify: ed.innerText.length > 0 BEFORE clicking Enviar
```

**Attachment upload:** `agent-browser exec upload "input[type=file]" <path>`
works directly against the hidden file input — no file-chooser dance needed.
**Use an ABSOLUTE path**: a relative path uploads a 0-byte file and Gmail
rejects it with "Este archivo contiene 0 bytes; por tanto, no se adjuntará."
After upload, verify `document.body.innerText` contains the filename before
sending.

**Send:** the compose Send control is a `div[role=button]` with text "Enviar".
A dispatched MouseEvent sequence works:

```js
['pointerdown','mousedown','pointerup','mouseup','click'].forEach(t =>
  btn.dispatchEvent(new MouseEvent(t, {bubbles:true, cancelable:true, view:window})));
```

Then confirm via `document.body.innerText.includes('Mensaje enviado')`.
**Always verify the body text landed before sending** — a failed fill is
silent and the email goes out empty (observed in production).
