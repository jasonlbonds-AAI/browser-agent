# Blocks Schema

The `blocks[]` array in task responses contains structured records of policy violations. This enables n8n to route and handle blocked actions.

---

## Schema
```json
{
  "type": "DOMAIN_BLOCKED | ACTION_BLOCKED | FIELD_BLOCKED",
  "rule": "string describing which rule triggered",
  "detail": { },
  "ts": "2026-02-11T17:30:00.000Z",
  "step_index": 3,
  "screenshot_ref": "shot-block-1234567890.png"
}
```

---

## Block Types

### `ACTION_BLOCKED`
A commit-like click was blocked.
```json
{
  "type": "ACTION_BLOCKED",
  "rule": "commit_boundary",
  "detail": {
    "action": "click",
    "selector": "button.submit",
    "element_text": "Place Order",
    "matched_keyword": "place order"
  },
  "ts": "2026-02-11T17:30:05.000Z",
  "step_index": 5
}
```

### `DOMAIN_BLOCKED`
Navigation to denied domain was blocked.
```json
{
  "type": "DOMAIN_BLOCKED",
  "rule": "denylist",
  "detail": {
    "url": "https://mail.google.com/",
    "domain": "mail.google.com"
  },
  "ts": "2026-02-11T17:30:00.000Z"
}
```

### `FIELD_BLOCKED`
Attempted input to protected field.
```json
{
  "type": "FIELD_BLOCKED",
  "rule": "password_field",
  "detail": {
    "selector": "input[type=password]",
    "field_type": "password"
  },
  "ts": "2026-02-11T17:30:03.000Z"
}
```

---

## Blocked Click Keywords

These trigger `ACTION_BLOCKED`:
- send, submit, confirm, pay, checkout
- purchase, authorize, book, finalize
- place order, sign in, log in, login, connect

---

## n8n Routing

Check for blocks in IF node:
```
{{ $json.blocks.length > 0 }}
```

Check specific type:
```javascript
const hasCommitBlock = $json.blocks.some(b => b.type === 'ACTION_BLOCKED');
```

---

## Current Status

**Note:** Block events are currently logged to audit file but not yet fully surfaced in the `blocks[]` response array. This is the next enhancement planned.
