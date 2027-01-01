# Rubric: Slice 1 — A provider failure shows as one

Feature: ensemble-shapes
Epic: ensemble-shapes/S1
Slice goal: The page and the lead thread say "provider failed" with the reason. No empty reply and no "done".
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Provider failures classify accurately and never look like an empty reply or done [CRITICAL]
**Must be true:** `piSession.providerFailure` detects `stopReason: "error"` on the newest turn, classifies `no credit` before `429` (`rate limit`), classifies `key refused`, `unavailable`, and `other`, uses a non-empty fallback string when `errorMessage` is absent, and never returns `lastResponse` of an earlier turn or marks the stop as `done`.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- provider_failure`.
- Inspect `coding_harness/pi/pi_session.ts` (`FAILURE_KINDS`, `providerFailureOf`) and `stop_delivery/deliver_stop.ts` (`factsOf`, `readingOf`).
- Verify `402 Insufficient credits` -> `no credit`, `429 exceeded your current quota` -> `no credit`, `429 Too Many Requests` -> `rate limit`, `401`/`403` -> `key refused`, `5xx`/`overloaded`/`fetch failed` -> `unavailable`, empty `errorMessage` -> `other`, and a later normal turn clears the failure.
**Scoring:**
- 1.0 — all classification cases pass, earlier reply text is suppressed, and `priority read` runs zero times on provider failures
- 0.5 — classification works for `429` and `other`, but quota-before-429 ordering or missing `errorMessage` lacks test coverage
- 0.0 — a failed provider turn yields an empty reply, runs `priority read`, or reports `done`

### C2 — The page and the lead thread show "provider failed" with the reason [CRITICAL]
**Must be true:** `GET /api/state` reports `status: "provider failed"` and `reading: { state: "not read", provider }`, the lead thread receives a `stop` entry naming the failure kind and reason, and the orchestrator input carries `providerFailure:`.
**Evidence to check:**
- Run `stop_delivery/provider_failure.test.ts` and `engineer_channels/web_page/lead_row.js` / `page_rules.js` checks.
- Inspect `team_lead_registry/team_lead_status.ts` and `engineer_channels/web_page_state.ts` to confirm `providerFailed` outranks `done` and `stopped`, and check `lead_row.js` `STATE_CLASS` and `page_rules.js` `STATUS_RANK`.
- Verify a subsequent real answer resets `status` away from `"provider failed"` and restores `reading.state === "read"`.
**Scoring:**
- 1.0 — page row, lead thread, and orchestrator block all report the provider failure and reason, and reset on recovery
- 0.5 — page status or lead thread shows the failure, but one surface lacks the failure reason or does not clear on the next answer
- 0.0 — page shows `"done"` or `"stopped"`, or the lead thread shows an empty stop

### C3 — Provider error text never leaks secrets [CRITICAL]
**Must be true:** `providerFailure.message` is passed through `d.redact(...)` before it reaches the orchestrator, the lead thread, or the page.
**Evidence to check:**
- Inspect `stop_delivery/deliver_stop.ts` (`recoveryOf`, `admitStop`) and `engineer_channels/web_page_state.ts`.
- Verify a test or code path where an error message containing a vault secret or API key value is redacted before storage and display.
**Scoring:**
- 1.0 — failure messages are redacted on all outbound surfaces (orchestrator input, lead thread, page state)
- 0.5 — redacted in `recoveryOf` and `admitStop`, but untested for secret-bearing error strings
- 0.0 — raw provider error text can expose a secret value on the page or in the thread

### C4 — Boundary record reflects S1 additions
**Must be true:** `docs/architecture/contexts/cobuilder-priority/boundary.yaml` records `provider_recovery/` and any new inbound/outbound module edges introduced in S1.
**Evidence to check:**
- Inspect `docs/architecture/contexts/cobuilder-priority/boundary.yaml` for `provider_recovery` and S1 edges (`deliver_stop.ts`, `oversight_host.ts`, `team_lead_status.ts`).
- Run `uv run pytest tests/test_boundary_check.py -q` (if present) or grep imports against `boundary.yaml`.
**Scoring:**
- 1.0 — `boundary.yaml` is up to date with every S1 module and edge
- 0.5 — most edges listed, one module or edge missing
- 0.0 — `boundary.yaml` was not updated for S1 at all

## Regression check

- All existing tests in `priority-dev/hosts/durable` (excluding Mac-only `bwrap` skips/failures noted in `HANDOVER.md`) must pass.
- Normal stops with `stopReason: "stop"` still run `priority read` and deliver `lastResponse` unchanged.

## Out of scope — do not penalise

- Wait retries, fallback switching, and `cannot go on` items (slice 2)
- Settings Fallbacks tab and YAML config persistence (slice 3)
- Live studio proof (slice 4)
