# Demo Walkthrough — Browser Agent Guardrails

This is the step-by-step demo script that proves the guardrails and audit trail.

## 1) Start the agent with guards ON
Run:
- npm run start
- or: node agent.js

When prompted for LIFT, press Enter (do NOT type LIFT).

Expected:
- ONE_TIME_LIFT_REMAINING=0

## 2) Prove Submit is blocked
On a page with a Submit button (safe sandbox or test form):
- Click Submit

Expected:
- Click blocked
- Red banner appears (blocked final action)
- Audit logs a blocked commit-click event

## 3) Restart and arm one-time LIFT
Stop agent with Ctrl+C.
Start again.

When prompted:
- Type EXACTLY: LIFT

Expected:
- ONE_TIME_LIFT ARMED
- ONE_TIME_LIFT_REMAINING=1

## 4) Prove exactly ONE Submit is allowed
- Click Submit once

Expected:
- Submit succeeds
- Audit logs one_time_lift_consumed
- Token is consumed immediately

## 5) Prove auto re-lock
After navigation/reload (or on another page):
- Click another Submit

Expected:
- Blocked again
- Red banner returns
- No further submits without restarting and re-authorizing

## 6) Prove audit file write
Press Ctrl+C.

Expected:
- “Caught SIGINT. Writing audit + closing…”
- audit-<timestamp>.json written (then moved to _scratch/audits if you run the cleanup move)

## Summary
- Default blocks final actions
- Human must explicitly authorize with LIFT
- Authorization allows one eligible commit click only
- Authorization persists across navigation but expires after use
- SIGINT produces an audit trail
