# Branch Protection / Ruleset Enforcement Proof

Purpose: prove that direct pushes to `main` are blocked and changes must go through a PR.

## Evidence (direct push attempt to main)
Expected behavior when pushing to `main`:
- Push is rejected.
- GitHub returns an error similar to:
  - "Protected branch update failed"
  - "Repository rule violations found"
  - "Changes must be made through a pull request."

## Current state
- This repository is configured so `main` is protected.
- All changes must be merged via Pull Request (PR).
