# Rubric: Slice 28 — Team leads push and open pull requests

Feature: priority-dev-vision
Epic: priority-dev-vision/E12
Slice goal: A job with a repo gets the vault token by name, and `git push` and `gh pr create` work inside the sandbox; the pull request link reaches the engineer's Telegram chat
Test command: `cd priority-dev && npm test --workspace hosts/durable`

## Criteria

### C1 — The token reaches the job by name [CRITICAL]
**Must be true:** A job whose goal names a repo gets `GITHUB_PERSONAL_ACCESS_TOKEN` from the vault as `GH_TOKEN` and `GITHUB_TOKEN` with no `secret:` line needed. The host's redaction of slice 24 hides the value everywhere the host shows text. A job with no repo does not get it.
**Evidence to check:**
- Tests: the environment of the start has the three names for a repo job and none for another job; a text with the value is redacted.
**Scoring:**
- 1.0 — tested both ways
- 0.5 — only the repo case
- 0.0 — the job lacks the token, or all jobs get it

### C2 — git push and gh pr work in the sandbox [CRITICAL]
**Must be true:** Inside the sandbox, `git push origin pl/<childId>` and `gh pr create` use the token: git through a credential helper that echoes `GH_TOKEN`, gh through its own environment. No value is in a file, a URL, or an argv.
**Evidence to check:**
- A test with a fake remote and a fake gh that record their environment and argv. The credential helper's file holds no value.
**Scoring:**
- 1.0 — both tested, no value anywhere
- 0.5 — one of them
- 0.0 — a value in a file or argv

### C3 — The link reaches the engineer [CRITICAL]
**Must be true:** The pull request link that the job creates reaches the engineer's Telegram chat through the existing job follow of slice 23, and is not redacted.
**Evidence to check:**
- A test with the fake Telegram port: the link text arrives once.
**Scoring:**
- 1.0 — tested
- 0.0 — missing

### C4 — Live pull request
**Must be true:** A live run on the studio opens a pull request on the scratch repo with a file the team lead wrote, and the evidence shows its URL and that no token value is in the evidence or the host log.
**Evidence to check:**
- The evidence file, and `gh pr view` output.
**Scoring:**
- 1.0 — shown
- 0.0 — not shown

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/secret_sharing/, repo_workspace/, telegram_delivery/ if the link needs it, the sandbox env, and the evidence file of this slice.

## Out of scope — do not penalise

- Anything that the slice description does not name.
