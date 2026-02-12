# Browser-Agent Executor

**Version:** `agent-2026.02.11-01` | **Status:** Operational Baseline

Proof-gated browser automation agent. Orchestrated by n8n. No sensitive data entry. No autonomous commits.

## Core Principle

> Automation may observe and propose, but only a human may commit.

## Quick Start

    npm install
    npm start
    curl http://127.0.0.1:8787/health

## HTTP API

| Endpoint | Method | Description |
|----------|--------|-------------|
| /health | GET | Agent status |
| /task | POST | Execute task |
| /commit | POST | Grant one-time lift |

## n8n Integration

From Docker use: `http://host.docker.internal:8787`

## Docs

See `docs/` folder: API.md, ARCHITECTURE.md, VERIFY.md, etc.
