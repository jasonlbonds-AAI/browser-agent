# Changelog

## [agent-2026.02.12-04] - 2026-02-13

### Bug Fix Release

**Fixed:**
- Removed duplicate `goto` blocks (was causing 4x block entries)

**Verified:**
- Domain blocking: 1 entry per blocked navigation
- Login buttons: Not blocked (Sign In works)
- Commit actions: Blocked and surfaced to `blocks[]`

---

## [agent-2026.02.12-03] - 2026-02-12

### Login Fix + Domain Enforcement

**Fixed:**
- Removed login keywords from blocked actions (`sign in`, `log in`, `login`, `connect`)
- Users can now click Sign In buttons without triggering blocks

**Added:**
- Domain enforcement with `blocks[]` surfacing
- Default denylist: banks (chase, bofa, wells fargo, citi, capital one), payments (paypal, venmo, zelle), adult sites
- `NAVIGATION_BLOCKED` events populate `blocks[]` with `rule`, `url`, `domain`, `ts`

---

## [agent-2026.02.12-02] - 2026-02-12

### Blocks Surfacing

**Added:**
- `ACTION_BLOCKED` events surfaced to `blocks[]` for commit-click blocking
- Structured block schema: `type`, `rule`, `detail`, `ts`

---

## [agent-2026.02.12-01] - 2026-02-12

### Incremental Fixes

**Fixed:**
- Syntax issues from patching
- Version stamping consistency

---

## [agent-2026.02.11-01] - 2026-02-11

### Stable Baseline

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

## Version Format

`agent-YYYY.MM.DD-NN`
- `YYYY.MM.DD` — Release date
- `NN` — Sequence number for same-day releases

---

## Git Tags

| Tag | Description |
|-----|-------------|
| `agent-2026.02.12-04` | Duplicate goto fix, all tests passing |
| `agent-2026.02.12-03` | Login fix + domain enforcement |
| `agent-2026.02.11-01` | Stable baseline |
| `one-time-lift-v1` | One-time lift with persistence |
| `baseline-guardrails-v1` | Initial click guard |
