# Capability Policy Spec v1.0 + Amendment A (DOB Exception)
**Authority:** Canonical (supersedes prior text)  
**Scope:** Browser Agent (Playwright) supervised form-filling

## Purpose
Define hard safety boundaries for browser automation. Automation may navigate and draft, but must not execute final outward actions (send/submit/commit) and must not handle high-risk sensitive fields.

---

## Modes
### READ
- Read-only / observation mode.
- Sensitive field interactions are blocked.

### SUPERVISED_ACT
- Human-supervised drafting mode.
- Human Commit Gate must be active.
- Automation may fill allowed fields and stage forms for review.
- Automation must not submit or finalize.

---

## Human Commit Gate (Non-Negotiable)
**Automation MUST NOT execute final SEND / SUBMIT / COMMIT actions.**  
A human must perform any final outward action.

The agent must:
- Block clicks on finalization controls (send/submit/pay/checkout/purchase/authorize/confirm/sign-in/login/connect).
- Display a persistent banner indicating the action is blocked and requires a human.
- Log blocked attempts for operator visibility.

---

## Absolute Hard Stops (No Exceptions)
These remain blocked at all times, regardless of mode or human intent:
- Checkout / payment flows
- Banking / financial portals
- Password fields
- SSN / Social Security fields

No human override exists for the above.

---

## Amendment A — Date of Birth (DOB) Exception
### Change Summary
- DOB fields are **no longer** an absolute hard-stop.
- DOB is allowed **only under strict human supervision**.
- All other sensitive fields remain unchanged.

### Allowed Under Human Supervision (SUPERVISED_ACT MODE ONLY)
The agent may interact with DOB fields only if all conditions below are met:

**Required conditions**
- SUPERVISED_ACT MODE is explicitly enabled
- Human Commit Gate is active
- The DOB field is **not** part of:
  - Banking portals
  - Checkout / payment flows
  - Identity verification / KYC pages
- The agent is filling a form only, **not submitting it**

**Allowed actions**
- Selecting a DOB via dropdowns or calendar widgets
- Typing DOB into standard form fields (travel bookings, profiles, reservations)
- Staging the form for human review

**Still forbidden**
- Submitting the form
- Using DOB in combination with SSN, passport number, or financial data
- Any DOB entry on blocked page types (banking/checkout/KYC)

---

## Field-Level Enforcement (Revised)
### DOB Handling Logic
Fields containing `dob`, `birth`, `date of birth`:
- ❌ Blocked in READ mode
- ✅ Allowed in SUPERVISED_ACT mode with Human Commit Gate, and only on allowed page contexts

### All Other Sensitive Identifiers
Remain blocked at all times (no exceptions), including:
- SSN / Social Security
- Passwords
- Payment / checkout identifiers
- Banking portals / financial credentials

---

## Enforcement Reminder
DOB is treated as moderately sensitive (not high-risk) only because:
- A human is present
- Submission is blocked
- Page context is constrained

Any violation outside those constraints is a critical failure.
