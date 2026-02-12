# Architecture

## System Overview
```
┌─────────────────────────────────────────────────────────────┐
│                         HOST MAC                             │
│                                                              │
│   ┌─────────────────────┐       ┌─────────────────────────┐ │
│   │   Browser-Agent     │       │      Docker             │ │
│   │   (Node/Playwright) │◄──────│   ┌─────────────────┐   │ │
│   │                     │ HTTP  │   │      n8n        │   │ │
│   │   127.0.0.1:8787    │       │   │  (orchestrator) │   │ │
│   └─────────────────────┘       │   └─────────────────┘   │ │
│              │                  └─────────────────────────┘ │
│              │ Playwright                                    │
│              ▼                                               │
│   ┌─────────────────────┐                                   │
│   │   Chromium Browser  │                                   │
│   └─────────────────────┘                                   │
└─────────────────────────────────────────────────────────────┘
```

---

## Network Topology (CRITICAL)

| From | To | Address |
|------|----|---------|
| Host Mac | Agent | `http://127.0.0.1:8787` |
| Docker (n8n) | Agent | `http://host.docker.internal:8787` |

**Why `host.docker.internal`?**
Docker containers have their own network. `127.0.0.1` inside a container points to the container itself, not the host. Docker provides `host.docker.internal` to reach the host machine.

**DO NOT USE:**
- `127.0.0.1` from Docker (points to container)
- `192.168.x.x` LAN IP (breaks local-only posture)

---

## n8n HTTP Request Node Config

### For `/health`:
```
Method: GET
URL: http://host.docker.internal:8787/health
```

### For `/task`:
```
Method: POST
URL: http://host.docker.internal:8787/task
Headers: Content-Type: application/json
Body (JSON): {"task_id": "...", "url": "...", "steps": [...]}
```

### For `/commit`:
```
Method: POST  
URL: http://host.docker.internal:8787/commit
Headers: Content-Type: application/json
Body (JSON): {"task_id": "..."}
```

**Common Error:** `"JSON parameter needs to be valid JSON"`
- **Cause:** Wrong body mode in n8n
- **Fix:** Use JSON body type with raw JSON

---

## Components

### Browser-Agent (Node.js + Playwright)
- Runs on host Mac at `127.0.0.1:8787`
- Executes browser tasks with safety guardrails
- Exposes `/health`, `/task`, `/commit` endpoints

### n8n (Orchestrator)
- Runs in Docker container
- Constructs task payloads (no secrets!)
- Dispatches to agent, processes results

### Human (Commit Authority)
- Reviews screenshots and audit logs
- Approves actions via `/commit` or performs manually

---

## Smoke Tests

**From Mac terminal:**
```bash
curl http://127.0.0.1:8787/health
```

**From inside Docker:**
```bash
curl http://host.docker.internal:8787/health
```

---

## Port Configuration

Default: `8787`

To change:
```bash
AGENT_PORT=9000 node agent.js
```

Then update ALL n8n URLs to use new port.
