# Cleanup Plan (Option 2) — Baseline Guardrails v1

## Safety rule for cleanup
- NO behavior changes.
- If a file move would require updating `require()` paths, we do that only after proving current behavior still works.

## Current known baseline
- Baseline code tag: baseline-guardrails-v1 (a968a07)
- Docs commit: 24a06b4
- Entrypoint: node agent.js
- Runtime dependency: guardrails-dom.js (required by agent.js)
- Scratch: _scratch/ (ignored)

## Proposed repo structure (target)
./
  agent.js                # Entrypoint (kept at root to avoid breaking habits)
  lib/
    guardrails-dom.js     # DOM guard logic
  docs/
    BASELINE.md
    SAFETY-GUARANTEES.md
    VERIFY.md
  test/
    test-form.html

## Cleanup steps (we will do one per proof gate)
2.2 Move docs into ./docs (no content change)
2.3 Move test-form.html into ./test (no content change)
2.4 Move guardrails-dom.js into ./lib and update require path in agent.js
2.5 Run VERIFY.md checks (block submit, LIFT works, SIGINT audit)
2.6 Optional: tighten .gitignore patterns for backups/audits (still keep _scratch)

## Non-goals
- No new features (that’s option 3/4 later).
- No changes to COMMIT MODE logic, keywords, or blocklist.
