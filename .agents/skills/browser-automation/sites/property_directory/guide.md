---
name: property-directory
description: Extract publicly listed rental directory data for user-directed review and contact a selected listing only after explicit confirmation.
verified: 2026-09-02
domains:
  - alquileresnuevaatlantis.com.ar
  - www.alquileresnuevaatlantis.com.ar
---

# Property Directory Scraping Guide

## Use case

Directory sites (e.g. `alquileresnuevaatlantis.com.ar`) list property owners with:
- Owner name
- Property address
- WhatsApp link (`wa.me/<phone>`)
- Social media links
- "Ver Detalle" link to property page

## Scope and privacy boundary

Use this guide only for user-directed review of data that the directory publicly publishes. Do not use it for bulk unsolicited outreach, scraping private data, or bypassing platform controls. Extract and review first; contact only a specific recipient after the user explicitly approves that recipient and message.

## Core flows

### Extract all listings with WhatsApp links

```javascript
// run via: browser.js exec eval "<snippet>"
(async () => {
  const cards = document.querySelectorAll('a[href*="wa.me"]');
  const results = [];
  const seen = new Set();
  cards.forEach(a => {
    const card = a.closest('article, div[class*="card"], div[class*="property"]')
      || a.parentElement?.parentElement?.parentElement;
    if (!card) return;
    const text = card.textContent || '';
    const name = text.split(/(?:Ver en|WhatsApp|Llamar|Ver Detalle)/)[0]?.trim().substring(0, 40) || '';
    const addr = text.match(/(?:Lebensohn|Hipolito|Cobo|Roldan)\s*\d+/i)?.[0] || '';
    const phone = a.href.match(/wa\.me\/(\d+)/)?.[1] || '';
    const key = phone || addr;
    if (seen.has(key)) return;
    seen.add(key);
    results.push({name, addr, phone});
  });
  return JSON.stringify(results);
})()
```

### Filter by address proximity

Define target streets (parallel to the reference point) and filter:

```javascript
const TARGET_STREETS = ['Lebensohn', 'Lebenshon', 'Hipolito Yrigoyen', 'Hipólito Yrigoyen', 'Cobo', 'Roldán', 'Roldan'];
```

Each match is approximately one block (~100m) from the reference point.

### Open one selected WhatsApp contact

The `wa.me/<phone>` URL format uses international format without `+` or spaces. Convert to `send?phone=` only after the user selects the recipient and approves the message:

```
wa.me/54911XXXXXXXX  →  web.whatsapp.com/send?phone=54911XXXXXXXX
```

Do not loop over multiple phone numbers or send templated unsolicited messages. Cross-reference existing contacts to avoid duplicates, present the candidate list to the user, and automate at most one explicitly approved conversation at a time.

## Gotchas

### Duplicate cards

**Problem:** The same listing may appear multiple times in the DOM (e.g. in both list and map views).

**Solution:** Use a `Set` to deduplicate by phone number or address before returning results.

### Name extraction is fragile

**Problem:** The owner name is mixed with button labels ("Ver en la red social", "WhatsApp", "Llamar", "Ver Detalle de la Propiedad").

**Solution:** Split on these known labels and take the first segment as the name. Truncate to 40 chars to avoid garbage.

### Address format varies

**Problem:** Addresses may use different spellings: "Lebensohn" vs "Lebenshon", "Hipolito Yrigoyen" vs "Hipólito Yrigoyen".

**Solution:** Use case-insensitive regex with alternate spellings when matching addresses.

## Validation

**Validated:** 2026-08-21 against `alquileresnuevaatlantis.com.ar` (74 listings extracted).

## agent-browser notes (verified 2026-10-24)
- Eval snippets must be IIFEs `(()=>{...})()` — a bare `() => expr` returns `{}`.
- There is no navigable "Ver Detalle" link — it is text without an href. Real links per card: `wa.me` + `tel:` + Facebook.
- The street regex only matches ~4 hardcoded streets; for a generic address use `\w+\s\d{3,4}`.
- Name+address are concatenated without a separator in textContent — careful when truncating.
