# Safety Guarantees

## Core Principle

> **Automation may observe and propose, but only a human may commit.**

---

## Guarantee 1: No Password Entry

- `<input type="password">` fields cannot receive input
- Keyboard events and programmatic value setting blocked
- Enforced via `lib/guardrails-dom.js`

---

## Guarantee 2: No Commit-Style Clicks

Clicks on elements containing these words are blocked:
- send, submit, confirm, pay, checkout
- purchase, authorize, book, finalize
- place order, sign in, log in, login, connect

Blocked clicks show red banner: "⛔ BLOCKED: Human must click..."

---

## Guarantee 3: Human Commit Gate

- `human_gate` step pauses task execution
- Returns `WAITING_HUMAN` status with screenshot
- Human must review before continuing

---

## Guarantee 4: One-Time Lift Only

- `/commit` endpoint grants exactly ONE allowed click
- After consumption, blocking resumes automatically
- File-based lift (`.LIFT` file) also supported
- Cannot be re-armed without explicit action

---

## Guarantee 5: Audit Trail

Every task produces:
- Audit JSON with all steps and block events
- Screenshots at checkpoints
- Timestamps for everything

---

## Non-Guarantees

| Risk | Why Not Covered |
|------|-----------------|
| Reading sensitive data | Agent can extract visible text (by design) |
| All harmful clicks | Keyword-based only; sophisticated attacks could bypass |
| Malicious payloads | Orchestrator (n8n) responsible for validation |

---

## Fail-Safe Hierarchy
```
1. Block by default (no commit clicks allowed)
         ↓
2. Require explicit lift (/commit with task_id)
         ↓
3. Allow ONE action only
         ↓
4. Re-lock automatically
         ↓
5. Log everything
```

---

## Security Posture

- Agent binds to `127.0.0.1` only (local)
- n8n never sends passwords/MFA/credentials
- Task payloads are safe if leaked
