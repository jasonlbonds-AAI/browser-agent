# Browser Agent Guardrails (Comet-style, human-supervised)

This repo is a hardened Playwright agent demo with **click guardrails** and a **human lift gate** designed to prevent automated “final outward actions” (submit/pay/confirm/etc).

## Safety model (high level)
Default behavior:
- ✅ Navigate / draft / fill
- ❌ Block final outward clicks: SEND / SUBMIT / CONFIRM / PAY / CHECKOUT / BOOK / PURCHASE / AUTHORIZE

Human lift:
- A terminal prompt requires typing **exactly** `LIFT`
- Current mode: **One-time lift** — allows exactly **one** eligible commit-style click, then automatically re-locks
- Lift persistence: survives navigation/reload (so it cannot be “re-armed” by page changes)

## Tags (known-good anchors)
- `baseline-guardrails-v1` — proven baseline click guard + COMMIT prompt + SIGINT audit
- `one-time-lift-v1` — one-time lift with cross-navigation persistence + auto re-lock

## Quickstart
Install:
```bash
npm install


