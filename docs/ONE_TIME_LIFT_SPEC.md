# One-Time LIFT (Option 3A) — Spec

## Goal
Allow exactly ONE commit-style click after human types `LIFT`, then automatically re-lock.

## Definitions
- "Eligible click": a click that would normally be blocked by the click guard keyword rules.
- "One-time window": a single eligible click attempt (regardless of whether navigation succeeds).

## Required behavior
1) Default: click guard blocks eligible clicks.
2) When COMMIT MODE prompts and human types exact `LIFT`:
   - Set `lift_remaining = 1`
3) On the next eligible click attempt:
   - Allow it (do not block)
   - Decrement `lift_remaining` to 0 immediately after the attempt
   - Re-enable blocking for subsequent eligible clicks automatically
4) If human presses Enter (no LIFT): `lift_remaining` stays 0.
5) If agent is restarted: state resets (no carryover).

## Audit requirements
- Log when LIFT is granted (lift_remaining becomes 1)
- Log when one-time lift is consumed (lift_remaining becomes 0)
