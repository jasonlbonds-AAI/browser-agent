# Verification Checklist

Quick smoke tests to verify the agent is working correctly.

---

## 1. Agent Health Check
```bash
curl http://127.0.0.1:8787/health | jq .
```

**Pass if:** `ok: true` and `agent_version` present

---

## 2. n8n Connectivity (from Docker)
```bash
curl http://host.docker.internal:8787/health
```

**Pass if:** Response received (not connection refused)

---

## 3. Basic Task Execution
```bash
curl -X POST http://127.0.0.1:8787/task \
  -H "Content-Type: application/json" \
  -d '{"task_id":"test-001","url":"https://example.com","steps":[{"type":"snapshot","label":"test"}]}'
```

**Pass if:** `status: "OK"` and screenshot file created

---

## 4. Click Guard Blocks Submit
```bash
curl -X POST http://127.0.0.1:8787/task \
  -H "Content-Type: application/json" \
  -d '{"task_id":"test-002","steps":[{"type":"goto","url":"https://httpbin.org/forms/post"},{"type":"click","selector":"button[type=submit]"}]}'
```

**Pass if:** Red banner appears in browser, form NOT submitted

---

## 5. Human Gate Pauses
```bash
curl -X POST http://127.0.0.1:8787/task \
  -H "Content-Type: application/json" \
  -d '{"task_id":"test-003","url":"https://example.com","steps":[{"type":"human_gate","reason":"Test pause"}]}'
```

**Pass if:** `status: "WAITING_HUMAN"` returned

---

## 6. Commit Lift Works
```bash
curl -X POST http://127.0.0.1:8787/commit \
  -H "Content-Type: application/json" \
  -d '{"task_id":"test-003"}'
```

**Pass if:** `status: "OK"` and `lift_remaining: 1`

---

## Quick Full Test
```bash
# Health
curl -s http://127.0.0.1:8787/health | jq -e '.ok == true' && echo "✅ Health OK"

# Basic task
curl -s -X POST http://127.0.0.1:8787/task \
  -H "Content-Type: application/json" \
  -d '{"task_id":"quick-test","url":"https://example.com","steps":[{"type":"snapshot","label":"verify"}]}' \
  | jq -e '.status == "OK"' && echo "✅ Task OK"
```

---

## Troubleshooting

**Agent not responding:**
```bash
pgrep -f "node agent.js"    # Check if running
lsof -i :8787               # Check port
cd ~/agent-lab/browser-agent && npm start  # Start it
```

**n8n can't reach agent:**
- Verify using `host.docker.internal` not `127.0.0.1`
- Check agent is running on host

**Task returns ERROR:**
```bash
curl -s http://127.0.0.1:8787/health | jq '.last_error'
```
