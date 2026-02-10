# Baseline Guardrails v1 (Locked)

**Repo state (authoritative):**
- Branch: `main`
- Baseline tag: `baseline-guardrails-v1`
- Baseline commit: `a968a07`

**What is proven working (as of baseline):**
✅ Click guard blocks Submit (red banner shows)  
✅ Audit file writes on SIGINT  
✅ COMMIT MODE prompt appears and requires exact `LIFT`  
✅ When `LIFT` is entered, submit succeeds (as proven)  
✅ Nothing else is considered “baseline” unless added via a new tagged release.

**Runtime entrypoint:**
- `node agent.js`

**Baseline files included:**
- `agent.js` (core agent + commit gate)
- `guardrails-dom.js` (DOM guard injection for click blocking)
- `.gitignore` (local scratch excluded)

**Non-baseline scratch artifacts:**
- `_scratch/` contains backups, patch scripts, audits and is ignored by git.
