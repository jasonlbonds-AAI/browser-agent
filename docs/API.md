# API Reference

**Base URL:** `http://127.0.0.1:8787` (from host)  
**From Docker (n8n):** `http://host.docker.internal:8787`

**Current Version:** `agent-2026.02.12-04`

---

## Endpoints

### `GET /health`

Check agent readiness and status.

**Response (200):**
```json
{
  "ok": true,
  "busy": false,
  "version": "agent-2026.02.12-04",
  "agent_version": "agent-2026.02.12-04",
  "uptime_ms": 45123,
  "active_task_id": null,
  "lift_remaining": 0,
  "last_task_seen_at": "2026-02-13T13:39:45.000Z",
  "last_error": null
}
```

| Field | Type | Description |
|-------|------|-------------|
| `ok` | boolean | Agent is healthy |
| `busy` | boolean | Currently executing a task |
| `agent_version` | string | Build version stamp |
| `active_task_id` | string/null | Task currently running |
| `lift_remaining` | number | One-time lift tokens available |
| `last_error` | object/null | Most recent error info |

---

### `POST /task`

Execute a browser automation task.

**Request:**
```json
{
  "task_id": "unique-task-id",
  "url": "https://example.com",
  "allowlist_domains": ["example.com"],
  "denylist_domains": ["competitor.com"],
  "steps": [
    { "type": "goto", "url": "https://example.com/page" },
    { "type": "fill", "selector": "#email", "value": "test@example.com" },
    { "type": "click", "selector": "#next" },
    { "type": "snapshot", "label": "after-click" },
    { "type": "human_gate", "reason": "Review before submitting" }
  ]
}
```

**Response (200 - Success):**
```json
{
  "task_id": "unique-task-id",
  "status": "OK",
  "current_url": "https://example.com/page",
  "artifacts": {
    "screenshots": ["/path/to/shot-after-click-1234567890.png"],
    "extracted": {},
    "audit_file": "/path/to/audit-1234567890.json"
  },
  "blocks": [],
  "agent_version": "agent-2026.02.12-04"
}
```

**Response (200 - With Blocks):**
```json
{
  "task_id": "deny-test-002",
  "status": "OK",
  "current_url": "about:blank",
  "artifacts": { ... },
  "blocks": [
    {
      "type": "NAVIGATION_BLOCKED",
      "rule": "denylist",
      "url": "https://www.paypal.com",
      "domain": "paypal.com",
      "ts": "2026-02-13T13:39:45.248Z"
    }
  ],
  "agent_version": "agent-2026.02.12-04"
}
```

**Response (200 - Waiting for Human):**
```json
{
  "task_id": "unique-task-id",
  "status": "WAITING_HUMAN",
  "waiting_reason": "Review before submitting",
  ...
}
```

**Status Values:**
| Status | Meaning |
|--------|---------|
| `OK` | Task completed (check `blocks[]` for violations) |
| `WAITING_HUMAN` | Paused at human gate |
| `ERROR` | Task failed |

---

### `POST /commit`

Grant a one-time lift to allow the next blocked commit action.

**Request:**
```json
{
  "task_id": "unique-task-id"
}
```

**Response (200):**
```json
{
  "status": "OK",
  "task_id": "unique-task-id",
  "lift_remaining": 1,
  "agent_version": "agent-2026.02.12-04"
}
```

**Errors:**
- `MISSING_TASK_ID` - No task_id provided
- `TASK_MISMATCH` - task_id doesn't match active task

---

## Step Types

| Type | Description | Fields |
|------|-------------|--------|
| `goto` | Navigate to URL | `url` |
| `fill` | Fill form field (blocked for password) | `selector`, `value` |
| `click` | Click element (blocked for commit buttons) | `selector` |
| `snapshot` | Take screenshot | `label` (optional) |
| `extract` | Extract text | `extract: [{name, selector}]` |
| `human_gate` | Pause for human review | `reason` |

---

## Domain Enforcement

**Task-level control:**
- `allowlist_domains` — Only these domains allowed (if specified)
- `denylist_domains` — These domains blocked (adds to default)

**Default Denylist:**
- Banks: chase.com, bankofamerica.com, wellsfargo.com, citi.com, capitalone.com
- Payments: paypal.com, venmo.com, zelle.com
- Adult: pornhub.com, xvideos.com, xnxx.com, xhamster.com, onlyfans.com

---

## Error Codes

| Code | Meaning |
|------|---------|
| `MISSING_TASK_ID` | Request missing `task_id` |
| `TASK_MISMATCH` | `/commit` called with wrong task_id |
| `INVALID_JSON` | Malformed request body |
| `BODY_TOO_LARGE` | Request exceeds 1MB |
