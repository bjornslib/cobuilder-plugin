# Rubric: Slice 4 — A live record proves the recovery

Feature: ensemble-shapes
Epic: ensemble-shapes/S1
Slice goal: On the studio, a real rate limit leads to a wait, and a real failure leads to a fallback model that does work.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Live studio record shows real rate-limit wait and retry [CRITICAL]
**Must be true:** `docs/plans/ensemble-shapes/live/slice-4-record.md` records a real run on the studio where a team lead hits a real provider rate limit (e.g., NVIDIA 429), shows `provider failed` on the page and lead thread without an empty reply or `done`, waits the configured backoff, and retries on the same model without starting an orchestrator turn.
**Evidence to check:**
- Read `docs/plans/ensemble-shapes/live/slice-4-record.md` for timestamps, real session/log excerpts, host state, and command output.
- Verify the wait elapsed (~60s) before the retry `CONTINUE_TEXT` was sent.
**Scoring:**
- 1.0 — real timestamps and logs prove rate-limit detection, quiet wait, and retry
- 0.5 — retry logged, but quiet orchestrator turn or wait duration is unclear
- 0.0 — no live record exists, or it uses fake models/mocks instead of the studio

### C2 — Live studio record shows real fallback switch that completes work [CRITICAL]
**Must be true:** The live record shows a real provider failure (exhausted retries or account/key failure) triggering a switch to a Settings fallback model that actually runs and finishes a real team lead task.
**Evidence to check:**
- Inspect `docs/plans/ensemble-shapes/live/slice-4-record.md` for Settings configuration, model switch log/event, and final `done` reading from the fallback model.
**Scoring:**
- 1.0 — real fallback switch occurred from Settings list and completed real work
- 0.5 — switch logged, but fallback lead did not finish its turn
- 0.0 — no real fallback switch occurred

### C3 — No secret or token leaks in the live record [CRITICAL]
**Must be true:** `docs/plans/ensemble-shapes/live/slice-4-record.md` contains zero API keys, GitHub tokens, or bot tokens.
**Evidence to check:**
- Run `grep -nE 'sk-[A-Za-z0-9_-]{16,}|nvapi-|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_|[0-9]{8,}:[A-Za-z0-9_-]{30,}|token=[0-9a-f]{16,}' docs/plans/ensemble-shapes/live/slice-4-record.md` and confirm no matches.
**Scoring:**
- 1.0 — grep returns no matches and manual scan shows no secret values
- 0.0 — any key or token value appears in the record

### C4 — Whole durable-host suite passes on the studio
**Must be true:** The full `priority-dev-durable-host` test suite (including Linux `bwrap` tests) ran and passed on the studio after S1 changes.
**Evidence to check:**
- Read studio test command output recorded in `docs/plans/ensemble-shapes/live/slice-4-record.md`.
**Scoring:**
- 1.0 — full suite pass output recorded with zero failures
- 0.5 — subset ran, `bwrap` or full suite summary omitted
- 0.0 — failing tests or no test run recorded

## Regression check

- All tests in `priority-dev/hosts/durable` pass on the studio.
- Studio host config and running processes are left clean without stray test leads.

## Out of scope — do not penalise

- Budget enforcement on paid fallback models (slice 6)
- Co-orchestrator fallbacks (`chief-orchestrator` C1)
