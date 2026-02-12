# Changelog

## [agent-2026.02.11-01] - 2026-02-11

### Current Stable Baseline

**Features:**
- HTTP API: `/health`, `/task`, `/commit` endpoints
- Click guard blocks commit-like actions (submit, pay, confirm, etc.)
- Password field blocking via DOM guards
- Human gate step for pausing execution
- One-time lift via `/commit` endpoint or `.LIFT` file
- Screenshot capture at any step
- Audit trail written to JSON

**Fixed:**
- Auto-navigation runs after `ensureBrowser()` (prevents about:blank)
- `ACTIVE_TASK_ID` cleared on response finish

---

## [one-time-lift-v1] - 2026-02-10

- One-time LIFT allows exactly one commit-style click
- Persists across navigation via `window.name`
- Auto re-locks after consumption

---

## [baseline-guardrails-v1] - 2026-02-09

### Initial Release

- Click guard blocks submit (red banner)
- DOM guard for password fields
- Audit file on SIGINT

---

## Version Format

`agent-YYYY.MM.DD-NN`
- `YYYY.MM.DD` — Release date
- `NN` — Sequence number for same-day releases

---

## Git Tags

| Tag | Description |
|-----|-------------|
| `baseline-guardrails-v1` | Initial click guard |
| `one-time-lift-v1` | One-time lift with persistence |
