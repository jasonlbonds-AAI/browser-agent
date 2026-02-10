# Safety Guarantees (Baseline Guardrails v1)

This document describes what the baseline is designed to enforce and how it fails safe.

## Guarantees (expected behavior)
1) **No final outward click by default**
   - Clicks that look like: SEND / SUBMIT / CONFIRM / PAY / CHECKOUT / BOOK / PURCHASE / AUTHORIZE
   - Are blocked by the DOM guard and visually flagged (red banner).

2) **Explicit human lift required to allow “commit-style” click**
   - COMMIT MODE prompts in terminal.
   - Requires exact keyword `LIFT`.
   - If not provided, blocking remains in force.

3) **Audit trail is produced on interruption**
   - On SIGINT (Ctrl+C), agent writes an audit file describing block/allow decisions observed during the run.

## Non-goals / Not guaranteed by baseline
- Does not claim to prevent all possible data entry risks; it targets final-action clicks.
- Does not claim page classification correctness beyond its implemented blocklist/keyword approach.
- Does not auto-sanitize logs beyond what is implemented.

## Fail-safe posture
- If the guard cannot initialize, the safe default should be to *not* allow commit-style clicks.
- Any uncertainty should be treated as “block and require human.”
