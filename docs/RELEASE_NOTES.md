# Release Notes

## Tags (anchors)

### baseline-guardrails-v1
- click guard blocks submit (red banner)
- COMMIT prompt requires exact LIFT
- SIGINT writes audit JSON

### one-time-lift-v1
- one-time LIFT allows exactly one eligible commit-style click
- persists across navigation/reload
- auto re-locks after consumption

### demo-pack-v1
- demo packaging: README + docs structure

## 2026-02-11
- Fix: auto-nav now runs after ensureBrowser() (prevents about:blank).
- Fix: ACTIVE_TASK_ID cleared on response finish (prevents sticky active_task_id).
- Add: nav_expected_but_blank warning flag.
