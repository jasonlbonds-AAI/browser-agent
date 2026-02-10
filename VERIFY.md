# Verify Baseline Guardrails v1

Goal: re-prove the baseline behaviors quickly on a fresh run.

## A) Verify repo baseline
Run:
    git rev-parse --short HEAD
    git tag --points-at HEAD
    git status -sb

Expected:
- HEAD is `a968a07` (or newer if you intentionally advanced)
- `baseline-guardrails-v1` points at `a968a07`
- working tree clean

## B) Verify click guard blocks submit
1) Start agent normally (no COMMIT MODE lift).
2) Navigate to a form page with a Submit button (test-form or a safe sandbox).
3) Attempt click on Submit.

Expected:
- blocked
- red banner visible

## C) Verify COMMIT MODE lift works
1) Start agent and trigger COMMIT MODE prompt.
2) Enter anything other than `LIFT`.

Expected: still blocked.

3) Re-run and enter exact `LIFT`.

Expected: Submit succeeds.

## D) Verify SIGINT audit file write
1) Start agent.
2) Perform at least one blocked action attempt (so there is something to log).
3) Press Ctrl+C.

Expected:
- audit json written (location depends on baseline implementation)
