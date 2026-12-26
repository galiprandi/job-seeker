---
name: linkedin
description: Automate LinkedIn with agent-browser. Covers messaging (send text + attachments via Voyager endpoints), bulk inbox fetch, profile navigation, job search, Easy Apply, connection requests, notifications, saved jobs, and the tiptap editor fix. Use when sending LinkedIn messages, reading inbox, applying to jobs, connecting with people, or extracting profile data. Part of the browser-automation skill.
verified: 2026-09-02
domains:
  - linkedin.com
  - www.linkedin.com
---

# LinkedIn Automation

Automate LinkedIn using a mix of UI interactions and internal Voyager API endpoints.

**Helper scripts:** `scripts/` in this directory ships portable CLIs and eval snippets (inbox, send, invite, search, warm-sourcing, easy-apply, upload). See `scripts/AGENTS.md` for the contract (`--profile`, `--session`, run-from-consumer-repo).

**Authorized use boundary:** use the user's own authenticated session only, for user-directed actions and explicit recipients/messages. No bulk messaging, unsolicited outreach, scraping for lead generation, or automation across accounts. Cookies and CSRF values stay inside the page context.

## Setup

```bash
# Open LinkedIn (headed is the default; also used for login)
node .agents/skills/browser-automation/scripts/browser.js open "https://www.linkedin.com" --headed

# If login needed: user logs in manually. No save-state/load-state is needed —
# the session persists automatically in .browser-profile/.

# Next sessions: just open, cookies are already there
node .agents/skills/browser-automation/scripts/browser.js open "https://www.linkedin.com"
```

## Messaging

### Bulk inbox fetch (PREFERRED over UI scraping)

One HTTP call returns ALL conversations with thread IDs, participant names, unread count, last message, and timestamp. **This is the foundation of safe messaging: always fetch thread IDs via API before sending, never rely on UI clicks.**

```bash
# Navigate to messaging first (loads required cookies)
node .agents/skills/browser-automation/scripts/browser.js goto "https://www.linkedin.com/messaging/"

# Bulk inbox fetch — GET /voyager/api/voyagerMessagingGraphQL/graphql?queryId=messengerConversations.<ID>&variables=(mailboxUrn:urn:li:fsd_profile:<selfId>)
# Headers: accept: application/vnd.linkedin.normalized+json+2.1, x-restli-protocol-version: 2.0.0, x-li-lang: en_US, csrf-token (computed in-page from JSESSIONID)
# Returns: { data: { messengerConversationsBySyncToken: { '*elements': [URNs] } }, included: { Conversation, Participant, Message objects } }
# Thread ID: extract from Conversation.backendUrn with regex /2-[A-Za-z0-9_-]+/
# Participant names: resolve from MessagingParticipant objects in included map (match entityUrn to *conversationParticipants refs, read firstName.text + lastName.text)
```

**Response structure (validated 2026-08-12):** two top-level keys — `data.data.messengerConversationsBySyncToken['*elements']` (array of conversation URNs) and `included` (flat map of all objects). Object types in `included`:
- `com.linkedin.messenger.Conversation` — `backendUrn` (contains thread ID), `*conversationParticipants` (refs), `unreadCount`, `lastActivityAt`, `messages`
- `com.linkedin.messenger.MessagingParticipant` — `entityUrn`, `participantType.member.firstName.text`, `participantType.member.lastName.text`, `participantType.member.profileUrl`
- `com.linkedin.messenger.Message` — individual messages

**Thread ID extraction:** `backendUrn.match(/2-[A-Za-z0-9_-]+/)`. The `==` suffix is part of the ID.

**Self ID extraction:** `document.documentElement.outerHTML.match(/ACoAA[A-Za-z0-9_-]{5,}/g)` → pick the most frequent match.

**Query ID discovery** (if endpoint returns HTML instead of JSON, the query ID changed):
```bash
node .agents/skills/browser-automation/scripts/browser.js exec eval "(function(){
  var entries = performance.getEntriesByType('resource');
  var conv = entries.filter(function(e){return e.name.indexOf('messengerConversations')>-1});
  return conv.map(function(e){return e.name.match(/queryId=(messengerConversations\.[a-f0-9]+)/)||[]}).map(function(m){return m[1]}).filter(Boolean);
})()"
```

**Decision logic after fetch:**
- `unreadCount > 0` → open that thread to read and respond
- `participants` includes target name → use that `threadId` for sending via API or URL navigation
- `lastActivityAt` → compare against your last review timestamp to detect new activity

### Navigate between conversations

*Validated 2026-08-23 against live LinkedIn Messaging.*

LinkedIn Messaging is a SPA where the conversation list and the active thread are separate panels.

**The reliable way: navigate by thread URL.** This is the only method that reliably switches conversations.

```bash
node .agents/skills/browser-automation/scripts/browser.js goto "https://www.linkedin.com/messaging/thread/2-XXXXX==/" --tab linkedin
# Wait for messages to load (poll .msg-s-event-listitem up to 15s)
```

**What does NOT work:**
- Sidebar clicks from `/messaging/` → URL stays on previous thread, message panel doesn't update (most common failure mode)
- Keyboard navigation (Arrow Down/Up) → only moves highlight, doesn't navigate
- `/messaging/` redirect → returns to last active thread, not a way to switch conversations

**Bulk navigation pattern:** loop through thread IDs from the bulk inbox fetch. Each navigation + load takes ~5-8 seconds (navigation + SPA hydration + message render).

```bash
for THREAD_ID in "2-AAAA==" "2-BBBB==" "2-CCCC=="; do
  node .agents/skills/browser-automation/scripts/browser.js goto "https://www.linkedin.com/messaging/thread/$THREAD_ID/" --tab linkedin
  # Poll for .msg-s-event-listitem (async loop, up to 15s), then extract messages
done
```

### Read messages (two methods)

*Validated 2026-08-23 against live LinkedIn Messaging.*

**Method 1: Voyager API (preferred)** — returns structured data with sender, body, timestamp.

```bash
# Navigate to messaging first (loads required cookies)
node .agents/skills/browser-automation/scripts/browser.js goto "https://www.linkedin.com/messaging/" --tab linkedin

# Fetch events — GET /voyager/api/messaging/conversations/<encodeURIComponent(THREAD_ID)>/events?start=0&count=50
# Headers: accept, x-restli-protocol-version, x-li-lang, csrf-token (same as bulk fetch)
# Returns: { included: { 'com.linkedin.voyager.messaging.Event': { *from (ref), eventContent.attributedBody.text, createdAt }, MessagingMember/MiniProfile: { firstName, lastName } } }
# Sender resolution: look up *from ref in included, read firstName + lastName
# Sort by createdAt ascending. count=50 returns last 50; paginate with start=50 or increase count.
```

**Thread ID format:** the `2-XXXXX==` from the bulk inbox fetch. The `==` suffix is part of the ID — include it when URL-encoding. If you get `{"data":{"status":400},"included":[]}`, the thread ID is malformed or missing the `==` padding.

**Method 2: DOM extraction (fallback)** — use when the API returns errors or the response structure changes.

```bash
# 1. Navigate to the thread by ID (include == suffix)
node .agents/skills/browser-automation/scripts/browser.js goto "https://www.linkedin.com/messaging/thread/2-XXXXX==/" --tab linkedin
# 2. Poll for messages to load (async, up to 15s): querySelectorAll('.msg-s-event-listitem').length > 0
# 3. Extract: querySelectorAll('.msg-s-event-listitem') → for each, isReceived = classList.contains('msg-s-event-listitem--other'); text = (querySelector('.msg-s-event-listitem__body') || item).innerText.trim(); push {dir: isReceived?'in':'out', text}
```

- Direction: class `msg-s-event-listitem--other` = received; absence = sent by you
- Message text selector: `.msg-s-event-listitem__body` (fall back to listitem `innerText`)
- Polling required: LinkedIn renders async; single eval without waiting returns `[]`
- Virtual scrolling: to load older messages, scroll `.msg-s-message-listcontainer` to top repeatedly (800ms between scrolls)

**Gotcha — sidebar clicks don't navigate:** always navigate directly to `https://www.linkedin.com/messaging/thread/<THREAD_ID>/` by URL.

**Gotcha — thread ID needs `==` in URL:** without `==` the page may load but show no messages.

### Send reply via Voyager API (SAFE: by thread ID)

**This is the only safe way to send a message.** The thread ID is obtained from the bulk inbox fetch. No UI interaction needed — the API call works from any LinkedIn page.

```bash
# Send reply — POST /voyager/api/messaging/conversations/<encodeURIComponent(THREAD_ID)>/events?action=create
# Headers: accept, x-restli-protocol-version, x-li-lang, csrf-token, content-type: application/json
# Body shape:
#   { eventCreate: { value: { 'com.linkedin.voyager.messaging.create.MessageCreate': {
#       attributedBody: { text: MESSAGE_TEXT, attributes: [] }, attachments: [] } } } }
# Returns: response containing conversationUrn with the thread ID — verify it matches THREAD_ID before reporting success
```

**Complete safe messaging flow (API-first, no UI clicks):**
1. Navigate to `https://www.linkedin.com/messaging/` (loads cookies)
2. Bulk inbox fetch → get all conversations with thread IDs + participant names
3. Filter by participant name → get the target `threadId`
4. Send via Voyager API with that exact `threadId`
5. Verify: response `conversationUrn` matches the `threadId`
6. (Optional) Navigate to `/messaging/thread/<threadId>/` to visually confirm in headed mode

This flow eliminates the entire class of "wrong recipient" errors. The thread ID comes from the API, not from a UI click that may or may not navigate.

### Send new conversation via Voyager API

```bash
# Send new conversation — POST /voyager/api/messaging/conversations?action=create
# Headers: accept, x-restli-protocol-version, x-li-lang, csrf-token, content-type: application/json
# Body shape:
#   { keyVersion: 'LEGACY_INBOX',
#     conversationCreate: { eventCreate: { value: { 'com.linkedin.voyager.messaging.create.MessageCreate': {
#         attributedBody: { text: MESSAGE_TEXT, attributes: [] }, attachments: [] } } },
#       recipients: [RECIPIENT_ID], subtype: 'MEMBER_TO_MEMBER' } }
# RECIPIENT_ID = '<fsd_profile_id>' (the ACoAA... string)
# Returns: conversationUrn containing the thread ID (2-XXXXX==) for future replies
```

### Open a conversation (SAFE: by thread ID)

**This is the only safe way to open a conversation for sending.** Navigate directly to the thread URL. Never open `/messaging/` and click a name in the sidebar — LinkedIn redirects to the last active thread, and sidebar clicks can be intercepted by the global nav header or search overlay, leaving the composer attached to the wrong thread.

```bash
# Navigate directly to the thread by ID
node .agents/skills/browser-automation/scripts/browser.js goto "https://www.linkedin.com/messaging/thread/2-XXXXX==/"
# Wait for load (poll .msg-s-message-list-container, up to 10s)
# Verify: extract thread ID from location.pathname (regex /thread\/(2-[^/]+)/) + h2 header text
# Confirm the thread ID matches the one you intended. Only then proceed to type and send.
```

### Open by name (FALLBACK — unreliable)

Click `.msg-conversation-listitem` matching h3 text. CRITICAL: verify thread identity before typing (recipient name + known message snippet in the thread container, or thread ID in URL). Sidebar clicks often fail to navigate or silently keep the previous thread. Verified 2026-12-07: an eval `.click()` on the conversation `<li>` inside the messaging panel switched the active thread and attached the composer to it — but this is not guaranteed, so always run the identity check and fall back to thread-URL navigation when it fails.

### Send via UI — tiptap fix (validated 2026-08-10)

The composer is `div[contenteditable]` (`div.msg-form__contenteditable`). LinkedIn uses ProseMirror/tiptap.

**MANDATORY recipient verification (added 2026-12-01 after 3 wrong-recipient incidents):**
Never send without proving the open thread belongs to the intended recipient. The conversation list auto-opens the most recent thread, and the compose box always accepts text regardless of which thread is active — typing into the wrong thread is silent until Send.

Before typing AND again in the same eval as the Send click:
```js
// 1. Locate the compose box and walk up ancestors until the container
//    that holds BOTH the recipient name and prior thread messages.
// 2. Require: container.innerText includes recipient display name
//    AND at least one known message snippet from that thread.
// 3. If check fails → ABORT, do not type, do not click Send.
```

Thread identity sources (any one suffices, prefer the strongest):
- Thread URL `location.pathname` contains the thread ID — compare against the ID from bulk inbox fetch
- `.msg-entity-lockup__entity-title` / `.msg-thread__link-to-profile` first line = participant name
- Ancestor container of `div.msg-form__contenteditable` contains participant name + prior messages

**New conversation (no existing thread):** get the recipient's compose URL from their profile Message link — it contains `profileUrn` + `recipient=<fsd_profile_id>`. Navigate to it directly:
```bash
# On the profile page, find the <a> wrapping the "Message" span:
#   a[href*="/messaging/compose/?profileUrn="] → href
node .agents/skills/browser-automation/scripts/browser.js goto "<that href>"
# The compose opens pre-addressed to that recipient. Verify the recipient
# chip/name in the compose area matches before typing.
```

**Post-send verification (added 2026-12-01):** clicking Send can silently fail and leave the text as a draft. After clicking, verify the message appears as a SENT event (timestamp + sender name in `.msg-s-event-listitem`/`.msg-s-message-group`) AND the compose box is empty. If the text is still in the box or no sent event appears → click `button.msg-form__send-button` again and re-verify. A draft state shows "Attach an image for your draft conversation" in the UI.

**Try first (semantic-first):** click the composer (snapshot ref or `find role textbox`), then `exec keyboard inserttext "<text>"` — `inserttext` inserts without key events and may satisfy rich editors. (verified 2026-12-07 on the messaging composer: single-line text lands in the draft, Send enables, message delivers — still run the mandatory recipient check and post-send verification below)

**Documented fallback (eval):** tiptap ignores `innerText`, `textContent`, `execCommand`, `fill`, and `keyboard type`. The proven way to trigger the framework's internal state and enable the Send button is to dispatch a `beforeinput` event with `inputType: 'insertFromPaste'` after setting `innerHTML`:

```bash
# 1. Focus: document.querySelector('div.msg-form__contenteditable').focus()
# 2. Set innerHTML with <p> tags, then dispatch:
#    el.dispatchEvent(new InputEvent('beforeinput', { bubbles:true, cancelable:true, inputType:'insertFromPaste', data: paragraphs.join('\\n'), dataTransfer: new DataTransfer() }))
#    el.dispatchEvent(new InputEvent('input', { bubbles:true, inputType:'insertFromPaste' }))
#    ('' in paragraphs array = blank line)
# 3. Wait for Send enabled: button[type=submit].msg-form__send-button not disabled
# 4. Click Send (via eval): document.querySelector('button.msg-form__send-button').click()
# 5. Verify SENT (not draft): the snippet must appear inside a sent
#    .msg-s-event-listitem/.msg-s-message-group with a timestamp, AND
#    div.msg-form__contenteditable must be empty. body.innerText alone
#    is NOT enough — draft text also lives in the DOM.
```

**Bad patterns (tested 2026-08-10):**
- `el.innerText = text` + `InputEvent('input')` → Send stays disabled
- `el.textContent = text` + `InputEvent('input')` → Send stays disabled
- `document.execCommand('insertText', false, text)` → Send stays disabled *(2026-12-01: WORKED on live threads — messages sent and verified. Keep as first try, fall back to beforeinput if Send stays disabled)*
- `browser.js exec fill <ref> <text>` → Send stays disabled
- `browser.js exec keyboard type <text>` (after click) → Send stays disabled
- Solution: `el.innerHTML = '<p>...</p>'` + `InputEvent('beforeinput', {inputType: 'insertFromPaste'})` → Send enables

**Send button selector:** click `button.msg-form__send-button` (class selector, not text match — "Send" text also matches "Open send options"). Verify post-send per the section above.

### Send with attachment (dash endpoint)

This is the only way to send attachments via endpoint. The attachment goes in `renderContentUnions`, NOT in `attachments` (which is silently dropped).

```bash
# Two-step flow:
# 1. Register upload — POST /voyager/api/voyagerVideoDashMediaUploadMetadata?action=upload
#    Headers: accept, x-restli-protocol-version, x-li-lang, csrf-token, content-type: application/json
#    Body: { mediaUploadType: 'MESSAGING_FILE_ATTACHMENT', fileSize: <bytes>, filename: FILE_NAME }
#    Returns: { data: { value: { singleUploadUrl, urn } } }
#
# 2. Upload file — PUT <singleUploadUrl> with content-type: <FILE_MIME>, body: <Blob of file bytes>
#    Wait ~2s after upload, then:
#
# 3. Send message — POST /voyager/api/voyagerMessagingDashMessengerMessages?action=createMessage
#    Headers: accept: application/json, x-restli-protocol-version, x-li-lang, csrf-token, content-type: text/plain;charset=UTF-8 (NOT application/json)
#    Body shape:
#      { message: { body: { attributes: [], text: MESSAGE_TEXT },
#          renderContentUnions: [{ file: { assetUrn: <urn from step 1>, byteSize, mediaType: FILE_MIME, name: FILE_NAME, url: <blob: URL> } }],
#          conversationUrn: 'urn:li:msg_conversation:(urn:li:fsd_profile:<self_id>,<thread_id>)',
#          originToken: <UUID v4> },
#        mailboxUrn: 'urn:li:fsd_profile:<self_id>',
#        trackingId: <16 random binary bytes as string, NOT a UUID string>,
#        dedupeByClientGeneratedToken: false }
```

**Key details for attachments:**
- `content-type: text/plain;charset=UTF-8` (NOT `application/json`)
- `trackingId`: 16 random binary bytes as string (NOT a UUID string)
- `originToken`: standard UUID v4
- `url`: a `blob:` URL from `URL.createObjectURL()` (required even though it's client-side)
- `conversationUrn` format: `urn:li:msg_conversation:(urn:li:fsd_profile:<self_id>,<thread_id>)`
- The asset does NOT need to be `AVAILABLE` before sending — the dash endpoint accepts it immediately after upload

### Attach via UI (fallback if endpoint fails)

Navigate to thread → `snapshot -i` → click "Attach a file" → `exec upload /path/to/file` (unverified after agent-browser migration — confirm `upload` exists in agent-browser) → fill message → click send. Attach buttons only appear when a conversation is open (not in the messaging list view).

## Connection requests (invites)

### Connect with note

The Connect button can be in: profile page, search results, or a dropdown. The modal varies (`connect-with-note`, `send-invite`).

```bash
# 1. Navigate to profile
node .agents/skills/browser-automation/scripts/browser.js goto "https://www.linkedin.com/in/<username>/"

# 2. Find & click Connect button (may be in "More" dropdown) — eval querySelectorAll('button, [role="button"]') for textContent === 'Connect'

# 3. If "Add a note" appears, click it — eval querySelectorAll('a, button') for textContent includes 'Add a note'

# 4. Wait for textarea (poll up to 3s), then fill: ta.value = NOTE; ta.dispatchEvent(new InputEvent('input', {bubbles:true}))

# 5. Click Send — eval querySelectorAll('button[type="submit"], button') for textContent includes 'Send' && !disabled
```

### Invite without note (URL pattern)

```
URL: https://www.linkedin.com/preload/custom-invite/?vanityName=<vanity>
```
- The vanity is the slug from the profile URL (`/in/<vanity>/`)
- For special characters (á, é, ç, ñ) use URL encoding (`%C3%A1`, `%C3%A9`, `%C3%A7`, `%C3%B1`)
- The "Add a note to your invitation" dialog appears automatically
- Search for the "Send without a note" button and click it

```bash
node .agents/skills/browser-automation/scripts/browser.js goto "https://www.linkedin.com/preload/custom-invite/?vanityName=<vanity>"
# Click "Send without a note": eval querySelectorAll('button, [role="button"]') for textContent includes 'Send without a note'
```

**Custom note limit:** LinkedIn has a weekly limit for custom notes. When exhausted, send invites without a note. Don't retry with a note.

**3rd+ connections:** Can't send invite. Mark as "no invite possible" and move to the next. Don't waste time trying workarounds.

## Notifications

```
URL: https://www.linkedin.com/notifications/
Strategy: parse article "Notification" elements via eval
```

```bash
node .agents/skills/browser-automation/scripts/browser.js goto "https://www.linkedin.com/notifications/"
# Poll for article elements (up to 10s), then extract:
# querySelectorAll('article') → map { text: a.innerText.substring(0,200), link: a.querySelector('a[href]')?.href || null }
```

## Saved jobs / job tracker

```
URL: https://www.linkedin.com/jobs-tracker/?stage=saved
Redirect: /my-items/saved-jobs/ -> /jobs-tracker/
Tabs: Saved, In Progress (dropdown: Draft, Clicked apply), Applied, Interview, Archived
```

```bash
node .agents/skills/browser-automation/scripts/browser.js goto "https://www.linkedin.com/jobs-tracker/?stage=saved"
# Poll for main (up to 10s), then extract:
# querySelectorAll('main a[href*="/jobs/view/"]') → map { role: ps[0].textContent, companyLocation: ps[1].textContent, url: c.href } (ps = c.querySelectorAll('p'))
```

## Job search

### Search jobs with Easy Apply

```
URL: https://www.linkedin.com/jobs/search-results/?keywords=<kw>&f_AL=true&sortBy=DD
Easy Apply badge: generic "Easy Apply" in job list cards (not just detail panel)
```

URL parameters:
- `f_AL=true` = Easy Apply only
- `sortBy=DD` = sorted by date (most recent first)
- Keywords with OR (URL encoded): `%22<Role1>%22%20OR%20%22<Role2>%22`

**New jobs UI (validated 2026-12-08):**

- `/jobs/search/` now **redirects to `/jobs/search-results/` and drops filter params**. Build the `search-results` URL directly.
- `location=`, `geoId=`, `f_WT=2` (remote) are **ignored** in the new UI — results stay scoped to the persisted location filter. Filter location client-side per card instead.
- **Location filter is a persisted UI chip, not the profile location** (validated 2026-12-26): the jobs page keeps a "Location <X>" filter button (e.g. it was stuck on "Sweden" and every search returned Sweden-only results regardless of URL params or profile location). To fix: click the chip → the panel shows a "Location" textbox + suggestion links (country, city) → click the desired one. It persists across searches. Check `button[aria-label^="Location"]` text before trusting results; wrong market = empty relevant pool even though the script's client-side filter looks healthy.
- `f_AL=true` and `sortBy=DD` still work.
- **No stable selectors:** cards have no `.job-card-container`, `data-job-id`, or `/jobs/view/` anchors — classes are obfuscated and rotate. Do not rely on class names.
- **Card structure:** the results list is a container whose children alternate card `DIV`s and `HR` separators. Find it as the `div` with the most card-like `DIV` children (innerText 40-1200 chars) among elements containing ≥4 badge texts (`Posted`, `early applicant`, `Easy Apply`, `Actively reviewing`, `Viewed`). Tag cards with a `data-*` attribute for later clicking.
- **Card text parse:** `innerText` lines = title (duplicated), company, location, then badges/date. First unique line is the title; next non-badge line is company; next is location.
- **Job URL:** cards expose no link. Click the card → SPA sets `?currentJobId=<id>` → canonical page is `/jobs/view/<id>/`.
- **Apply button:** detail pane has `main button` with text `Easy Apply` / `Solicitud sencilla` — match by text, not class.
- **Safety:** always verify the detail-pane title matches the intended job before applying (stale card clicks silently retarget the pane).

**Legacy UI (pre-2025, keep as fallback):**

```
URL: https://www.linkedin.com/jobs/search/?keywords=<kw>&location=<loc>&f_AL=true&f_WT=2&sortBy=DD
Cards: main .job-card-container, [data-job-id], .jobs-search-results__list-item, li[data-occludable-job-id]
Extract: h3/.job-title, h4/.company-name, a[href*="/jobs/view/"]
```

**Location filter gotcha (legacy UI):** LinkedIn persists the user's profile location as the default search location. Even with `f_WT=2` (remote), results are scoped to that location's job market. Always include `&location=Worldwide` — without it, searches may return 0-7 results instead of 20+.

**Pagination:** ~25 results per page. Either scroll or paginate; the new UI virtualizes the list, so scroll to load more cards before extracting.

### Post search for job openings (content search)

**Queries that work (ordered by effectiveness):**
1. `"<Role>" "hiring" LATAM` in `search/results/content/` with `sortBy="date_posted"` and Posts filter. Most productive query. Returns posts from recruiters and hiring managers with visible contact emails.
2. `"<Role>" "<City>" "hiring"` for geo-specific searches. Returns local posts with direct emails.
3. `"<Role in user's language>" "buscamos"` (or equivalent in the user's language) for searches in the local language.
4. `#hiring + <Role> keywords` (hashtags). LinkedIn doesn't support OR between hashtags. Simplify to one hashtag + keywords.

**Queries that don't work:**
- Multiple hashtags with OR: LinkedIn treats them as literal text
- Very long combinations with many ANDs: returns 0 results or irrelevant results
- Niche hashtags: low volume, almost no results

**Post extraction pattern:**
1. Go to `search/results/content/?keywords=...&sortBy="date_posted"`
2. Snapshot -> grep `button.*post by` for authors
3. grep `url.*in/` for profile URLs (3 repeated URLs per author)
4. grep `text:.*<Role keywords>|text:.*hiring` for post content
5. grep `mailto:` to extract direct contact emails
6. Scroll with `window.scrollBy(0, 5000)` + snapshot for more results

## Easy Apply flow

**Repeatable pattern:**
1. Snapshot of the job list -> grep `strong.*:` for titles
2. Click the job title (ref from the `strong`)
3. Snapshot -> grep `Easy Apply to` for the button
4. Click Easy Apply -> dialog opens
5. Loop: search for `Continue to next step` | `Review your application` | `Submit application` with grep, click
6. If there's a `textbox` with `*` (required), fill and continue
7. If there's a `combobox` with `Select an option`, select the appropriate option
8. If there are `radio` groups with `Required`, click the generic label (not the radio input)
9. If there's `Please make a selection` (alert), a radio is missing selection
10. Progress bar: 0% -> 25% -> 33% -> 50% -> 67% -> 75% -> 100% (varies per form)
11. At 100%: `Submit application` -> click -> `Your application was sent to <company>!`

**Common question types:**
- Years of experience with [tech]: fill from your data source
- Language level: fill from your data source
- Current location: fill from your data source
- Salary expectation: fill from your data source
- Consent/privacy: always accept
- Diversity/accessibility: fill from your data source

**If a required field is missing data:** stop and ask the user. Never invent values.

**Common Easy Apply pitfalls:**
- Some companies have extremely long forms (8+ steps). Patience, fill everything.
- Some forms have radios without a direct ref. Click the `generic` label that wraps the text ("Yes", "No").
- Some forms have `combobox` that appear selected but aren't. Verify with `option.*selected`.
- The "Continue" button may not advance if there are errors. Always grep `Please make a selection` | `Please enter a valid answer` | `Required` after each click.
- Some forms open a file chooser when clicking "Attach". Use `browser.js exec upload <path>` immediately. (unverified after agent-browser migration — confirm `upload` exists in agent-browser)
- **"Continue applying" safety dialog**: LinkedIn may show a "Job search safety reminder" dialog with a "Continue applying" button when navigating to a job page. This dialog blocks the Easy Apply button. Dismiss it first by clicking "Continue applying" before attempting to click Easy Apply.
- **Multi-page forms with required questions**: Many Easy Apply jobs have 3-5 page forms with required text inputs, radio groups, and comboboxes on page 3+ ("Preguntas adicionales"). The automated script (`linkedin-easy-apply.js`) may skip these because it can't answer job-specific questions. For batch applications, jobs without additional questions (1-2 page forms) succeed; jobs with custom questions require manual intervention.
- **Easy Apply button click reliability**: `dispatchEvent` with mouse events may not open the compose dialog. Use direct `click` via ref from snapshot (`node .agents/skills/browser-automation/scripts/browser.js exec click <ref>`) for reliable results. The button ref can be found by grepping the snapshot for `Easy Apply to`.
- **Form dialog detection**: The Easy Apply form dialog may not match `[role=dialog]` in some LinkedIn versions. Check for the heading "Apply to <Company>" or the text "X/Y pages" to confirm the form is open.
- **External ATS mislabels**: `f_AL=true` results can still include jobs that hand off to an external ATS (Lever, Greenhouse) via a "Review job post" interstitial. Detect by the apply dialog never opening within ~8s of clicking Easy Apply; bail early instead of looping the step budget. If `location.href` leaves `linkedin.com`, the flow is external — skip.
- **Dialog-scoped action clicks**: page-level buttons (carousels, messaging widgets) share labels like "Next"/"Review" with the modal. Scope action-button clicks to `[role="dialog"]` / `[class*="artdeco-modal"]` first, fall back to `document` only when the scoped button is absent — but NOT when it is disabled (a disabled dialog button means validation is blocking; clicking a page-level lookalike does nothing).
- **Hidden radio inputs**: LinkedIn renders native `input[type=radio]` visually hidden; `input.click()` alone may not toggle the UI state. Click `input.closest('label')` (or the input itself as fallback) and dispatch `change`+`input`. Group containers include `fieldset`, `[role="radiogroup"]`, `[data-test-form-builder-radio-button-form-component]`, and `.fb-form-element`; dedupe radios across nested groups.
- **Arg splitting**: when shelling out to the CLI (`fill "value with spaces"`), a naive `args.split(' ')` corrupts every multi-word value. Use a quote-aware tokenizer that treats `"..."` as one arg and unescapes `\"`.
- **evalJSON double-parse**: helpers that `JSON.parse` an already-parsed eval result throw `Unexpected end of JSON input` and silently drop the payload. Guard with `Array.isArray(result) ? result : JSON.parse(result || '[]')`.
- **Autocompletes (location/city/school)**: `fill()` does not trigger LinkedIn's typeahead. Focus the real input, clear it, `type` keystrokes, wait ~2.5s for `[role="option"]`/`[class*="typeahead"] li`, then click the first suggestion via mousedown+mouseup+click; ArrowDown+Enter is the fallback. If `opts:0` after typing, the value may have been corrupted upstream (see arg splitting) — retype before concluding the field is broken.
- **Spurious blocker diagnostics**: a `fieldset`/`[role="radiogroup"]` with custom (non-`input[type=radio]`) controls shows as "unanswered radio" even when nothing is required. Only flag groups that actually contain `input[type="radio"]`.

**Captcha:** if a captcha appears, stop and ask the user. Never attempt to solve programmatically.

## Profile navigation

### Find someone's profile ID

```bash
node .agents/skills/browser-automation/scripts/browser.js goto "https://www.linkedin.com/in/<username>/"
# Extract: match /ACoAA[A-Za-z0-9_-]{5,}/g from outerHTML, count occurrences, return most frequent
```

### Navigate to a conversation by thread ID

```bash
node .agents/skills/browser-automation/scripts/browser.js goto "https://www.linkedin.com/messaging/thread/2-XXXXX==/"
```

## Voyager API reference

All Voyager API calls must run inside the LinkedIn page context. Compute and consume the CSRF header inside the same `eval`; never print or save it. Required headers:

```
accept: application/vnd.linkedin.normalized+json+2.1
x-restli-protocol-version: 2.0.0
x-li-lang: en_US
csrf-token: <computed in-page from JSESSIONID>
```

Use the `voyagerFetch` helper pattern in [voyager-api.md](voyager-api.md). See that file for detailed endpoint documentation.

## Publishing posts

See [posting.md](posting.md) for the full posting workflow (composer variants, tiptap/Quill fixes, scheduling, deletion, reading your own posts).

## Bad patterns summary

**Messaging tiptap editor (tested 2026-08-10):**
- `innerText`/`textContent` + `InputEvent('input')` → Send stays disabled (tiptap ignores it)
- `execCommand('insertText')` → Send stays disabled
- `browser.js exec fill` / `browser.js exec keyboard type` → Send stays disabled
- Solution: `innerHTML` + `InputEvent('beforeinput', {inputType: 'insertFromPaste'})` → Send enables

**Posting Quill editor (validated 2026-08-23):**
- `innerHTML` + `beforeinput`/`ClipboardEvent('paste')`/`execCommand('insertText')`/`innerText` + `input` → text appears visually but "Post" button stays disabled (Quill internal state not updated)
- Solution: `browser.js exec keyboard type` (real keyboard input) → Quill registers it, Post enables

**Navigation:**
- Sidebar clicks from `/messaging/` → URL doesn't change, wrong thread (most common failure mode)
- Arrow keys in conversation list → only moves highlight, doesn't navigate
- `/messaging/` (no thread ID) → redirects to last active thread, not a way to switch

**Thread IDs:**
- Missing `==` suffix in URL → page may load but show no messages; API returns `{"data":{"status":400},"included":[]}`
- Trusting header text instead of URL thread ID → composer may be attached to wrong thread

**Attachments:**
- Putting attachment in `attachments` array → silently dropped; must use `renderContentUnions`
- Using `content-type: application/json` for dash endpoint → fails; must use `text/plain;charset=UTF-8`
- Using UUID string for `trackingId` → fails; must be 16 random binary bytes as string

**Job search:**
- Missing `&location=Worldwide` → results scoped to profile location (0-7 instead of 20+)

## agent-browser notes (verified 2026-10-24)
- Feed extraction: obfuscated CSS classes. Use `main div[role="listitem"]` with `h2` "Feed post".
- Notifications: no longer `<article>` elements; they are `main a` with text — snapshot + grep on links works.
- `*elements` in messengerConversationsBySyncToken may come back empty: iterate `included` by `$type`.
- Self ID (ACoAA): does not appear on /feed/ — extract it from /messaging/ or a profile page.
- People search: profile URLs via `main a[href*="/in/"]`, names/Connect refs via snapshot.
- Profile h1 may be null — use the snapshot's level-1 heading or the first `main p`.

## Multiline messages (verified 2026-10-24)
- `exec keyboard type` does NOT interpret `\n` — they stay as literal characters in the sent text.
- For multiline: `keyboard type` per chunk + `press Shift+Enter` between paragraphs (plain Enter SENDS the message in LinkedIn's composer).
- Alternative: `exec keyboard inserttext` with the full text (verified 2026-12-07 for single-line text on the messaging composer; multiline `\n` handling unverified), or paste via eval with innerHTML and `<br>`/`data-start` for many paragraphs.

## Profile editing — summary, experience, languages (validated 2026-11-14)

Profile edit forms are full pages, not modals:

- Summary/About: `/in/<user>/edit/forms/summary/new?profileFormEntryPoint=PROFIL`
- Experience list (with position IDs): `/in/<user>/details/experience/`
- Position edit: `/in/<user>/details/experience/edit/forms/<positionId>/`
- Language edit: `/in/<user>/details/languages/edit/forms/<languageId>/`
- Skills add: `/in/<user>/skills/edit/forms/new/` (full-page form)

**Summary editor is ProseMirror/tiptap** (`.ProseMirror` contenteditable, NOT a
textarea). To replace the whole text reliably:

```js
const ed = document.querySelector('.ProseMirror');
ed.focus();
const sel = window.getSelection();
const r = document.createRange();
r.selectNodeContents(ed); sel.removeAllRanges(); sel.addRange(r);
document.execCommand('delete');
// insertHTML preserves paragraph breaks — build '<p>para1</p><p>para2</p>'
document.execCommand('insertHTML', false, html);
```

Verify `ed.innerText.length` before clicking Guardar. Save redirects to a
`/edit/forms/next-action/premium-*` upsell URL — that IS success, not an error.

**Experience dates are NATIVE `<select>` elements**, not the combobox UI shown
in snapshots. Clicking the snapshot combobox options does not commit. Set the
value and dispatch events directly:

```js
const sels = document.querySelectorAll('select');
// order: location-type, employment-type, start-month, start-year, end-month, end-year, locale
const endMonth = sels[4], endYear = sels[5];
endMonth.value = '9';  // months are 1-12 (Septiembre = 9)
endYear.value = '2025';
endMonth.dispatchEvent(new Event('change', {bubbles:true}));
endMonth.dispatchEvent(new Event('input', {bubbles:true}));
```

"Actualmente tengo este cargo" is a checkbox input — toggle via `.click()` on
the input (the snapshot ref click may not register). Unchecking it reveals the
end-date selects.

**Delete a position:** "Eliminar" button → confirmation is a plain `div`
(heading "Eliminar puesto", NOT `role=dialog`) with a second "Eliminar" button.
Snapshot the confirm button ref fresh — refs change after the first click.

**Skills "Añadir aptitud" widget — KNOWN LIMITATION (validated headless AND
headed, 2026-11-14):** typing a skill name shows suggestions, but no synthetic
interaction selects one — `click` on option/button refs, `find role option
click`, ArrowDown+Enter, and dispatched mouse-event sequences all leave the
raw text in the input and Guardar never enables. The widget appears to require
a trusted user gesture. Workaround: leave the form open for the user to click,
or add skills from the LinkedIn mobile app.

**OpenToWork check:** `/jobs/preferences` shows "En busca de empleo" plus the
visibility selector ("visible solo para técnicos de selección" = recruiters
only). Verify there rather than guessing from the profile banner.
