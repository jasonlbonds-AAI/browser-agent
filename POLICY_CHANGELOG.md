# Policy Changelog

## 2026-02-10 — v1.0 + Amendment A (DOB Exception)
### Summary
- Implemented canonical Capability Policy Spec v1.0 with Amendment A.
- DOB is permitted only in SUPERVISED_ACT mode with Human Commit Gate active and only on allowed page contexts.
- All other sensitive fields remain absolute hard stops.

### Enforcement Added
- Human Commit Gate (DOM-level) blocks final outward actions:
  - send / submit / pay / checkout / purchase / authorize / confirm / sign in / login / connect
- Field-level enforcement:
  - Password fields: always blocked
  - SSN fields: always blocked
  - Passport fields: always blocked
  - DOB fields:
    - blocked in READ mode
    - allowed only in SUPERVISED_ACT + Human Commit Gate + non-banking/checkout/KYC context

### Verification
- Local safe test form added (`test-form.html`)
- Confirmed:
  - READ mode: DOB blocked
  - SUPERVISED_ACT: DOB allowed
  - Password/SSN/Passport always blocked
  - Submit remains blocked by commit gate
