# Blocks Schema

The `blocks[]` array in task responses contains structured records of policy violations. n8n can route on these to trigger notifications, human review, or workflow branching.

---

## Current Implementation (agent-2026.02.12-04)

### `NAVIGATION_BLOCKED`
Navigation to denied domain was blocked.
```json
{
  "type": "NAVIGATION_BLOCKED",
  "rule": "denylist",
  "url": "https://www.paypal.com",
  "domain": "paypal.com",
  "ts": "2026-02-13T13:39:45.248Z"
}
```

**Rules:**
- `denylist` — URL matched default or task-specific denylist
- `allowlist` — URL not in task's allowlist (when allowlist is specified)

### `ACTION_BLOCKED`
A commit-like click was blocked.
```json
{
  "type": "ACTION_BLOCKED",
  "rule": "commit_boundary",
  "detail": {
    "selector": "button[type=submit]",
    "element_text": "Place Order"
  },
  "ts": "2026-02-13T13:41:07.312Z"
}
```

---

## Blocked Domains (Default Denylist)

**Banks:**
- chase.com, bankofamerica.com, wellsfargo.com, citi.com, capitalone.com

**Payments:**
- paypal.com, venmo.com, zelle.com

**Adult:**
- pornhub.com, xvideos.com, xnxx.com, xhamster.com, onlyfans.com

---

## Blocked Click Keywords

These trigger `ACTION_BLOCKED`:
- send, submit, confirm, pay, checkout
- purchase, authorize, book, finalize, place order

**Not blocked (login allowed):**
- sign in, log in, login, connect

---

## n8n Routing Examples

**Check for any blocks:**
```
{{ $json.blocks.length > 0 }}
```

**Check specific block type:**
```javascript
const hasNavBlock = $json.blocks.some(b => b.type === 'NAVIGATION_BLOCKED');
const hasActionBlock = $json.blocks.some(b => b.type === 'ACTION_BLOCKED');
```

**Route by rule:**
```javascript
const hitDenylist = $json.blocks.some(b => b.rule === 'denylist');
```
