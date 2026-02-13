# Browser-Agent Executor

**Version:** `agent-2026.02.12-04` | **Status:** Operational

Proof-gated browser automation agent. Orchestrated by n8n. No sensitive data entry. No autonomous commits.

## Core Principle

> Automation may observe and propose, but only a human may commit.

## Quick Start
```bash
npm install
npm start
curl http://127.0.0.1:8787/health
```

## HTTP API

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/health` | GET | Agent status and version |
| `/task` | POST | Execute browser task |
| `/commit` | POST | Grant one-time lift for blocked action |

## n8n Integration

From Docker containers, use: `http://host.docker.internal:8787`

## Safety Boundaries

**Blocked Domains (default):**
- Banks: chase, bofa, wells fargo, citi, capital one
- Payments: paypal, venmo, zelle
- Adult sites

**Blocked Actions:**
- Submit, Pay, Confirm, Checkout, Purchase, Authorize, Book, Finalize

**Allowed:**
- Login buttons (Sign In, Log In)

## Policy Violations

All blocks are surfaced in the `blocks[]` array of task responses:
- `NAVIGATION_BLOCKED` — Denied domain
- `ACTION_BLOCKED` — Commit button click

## Documentation

See `docs/` folder:
- `API.md` — Endpoint reference
- `BLOCKS_SCHEMA.md` — Block event format
- `ARCHITECTURE.md` — System design
- `CHANGELOG.md` — Version history
- `VERIFY.md` — Test procedures
