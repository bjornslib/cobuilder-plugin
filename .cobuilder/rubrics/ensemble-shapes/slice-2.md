# Rubric: Slice 2 — The host tries again, then changes the model

Feature: ensemble-shapes
Epic: ensemble-shapes/S1
Slice goal: It waits 1, 2, and 5 minutes, then goes to the next model. With nothing left, you get one item. It goes on after a host restart.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Retry waits, immediate fallback switching, and provider exclusion [CRITICAL]
**Must be true:** Transient failures (`rate limit`, `unavailable`) wait `60_000`, `120_000`, and `300_000` ms on the same model without starting a new process. Account or persistent failures (`no credit`, `key refused`, `other`) switch immediately without waiting. `no credit` and `key refused` exclude all candidate models on the same provider. Unrunnable fallback models are skipped without stalling recovery.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- recovery_step provider_recovery`.
- Inspect `provider_recovery/recovery_step.ts` and `provider_recovery/provider_recovery.ts`.
- Verify only team leads use fallbacks; orchestrator, sub agents, inspector, and stop reader have none.
**Scoring:**
- 1.0 — all schedules, immediate-switch kinds, provider exclusions, unrunnable-model skips, and team-lead-only scope hold and pass tests
- 0.5 — retry schedule works, but provider exclusion or unrunnable-model skip is incomplete or untested
- 0.0 — retries spin immediately, fail to switch models, or crash on an unrunnable fallback

### C2 — Quiet host note during recovery, orchestrator rule, and one exhaustion item [CRITICAL]
**Must be true:** While recovery is active (`recovery.asks === false`), the host logs the stop via `noteHostRecord` and starts zero orchestrator turns. `priority-dev/agents/orchestrator.md` instructs the orchestrator not to steer on `"The model provider ended this turn"`. When no fallback remains, the host opens one `question` item (`cannot go on`) and notifies the engineer.
**Evidence to check:**
- Inspect `stop_delivery/deliver_stop.ts` (`admitStop(..., quiet)`), `conversation_host/host_input.ts` (`noteHostRecord`), and `priority-dev/agents/orchestrator.md`.
- Run `provider_recovery/provider_recovery.test.ts` and verify an assertion that zero orchestrator model calls/turns fire while recovery waits or switches.
- Verify that once `cannot go on` opens, duplicate stops do not open extra items and `orchestrator_prompt.test.ts` passes.
**Scoring:**
- 1.0 — zero orchestrator turns fire during active recovery (tested), prompt rule is in place, and exactly one `question` item opens on exhaustion
- 0.5 — `noteHostRecord` is wired in code, but tests do not assert zero orchestrator turns during recovery
- 0.0 — each failed stop wakes the orchestrator into a turn, or exhaustion opens zero or multiple items

### C3 — Recovery survives host restart and SIGKILL without leaving a lead stuck [CRITICAL]
**Must be true:** Active recoveries persist in `priority.provider_recoveries`. Across a host restart (including `SIGKILL`), `recovery.start()` re-arms pending waits or switches, launches a new process on the saved model if needed, and skips sending `CONTINUE_TEXT` if the team lead is already running (`turnRunning`) or answered (`answered`). If a retry `restart()` throws or `steer()` returns `"refused"`, recovery does not leave the lead silently stuck forever.
**Evidence to check:**
- Run `provider_recovery/provider_recovery.test.ts` and check for a `SIGKILL` or real restart test plus refusal/error handling in `provider_recovery.ts` (`attempt()` and `plan()`).
- Inspect `team_lead_oversight/oversight_host.ts` order of `catchUpTeamLeads` and `recovery.start()`.
- Check whether `plan()` deletes `Recoveries` before `d.ask()` (crash window) and whether `attempt()` handles `steer === "refused"` or `restart()` failure.
**Scoring:**
- 1.0 — restart recovery works across `SIGKILL`, already-running leads are skipped, and `attempt()`/`plan()` failures cannot strand a lead silently
- 0.5 — graceful host close + reopen test passes, but `SIGKILL` or `attempt()` steer-refused/ask-crash edge case is unhandled or untested
- 0.0 — recoveries are lost on host restart, or restart re-triggers completed/running leads

### C4 — Recovery resets after an answer and updates `boundary.yaml`
**Must be true:** A successful team lead answer (`answered(childId)`) cancels timers and clears `Recoveries` so the next failure starts again at 1 minute. `docs/architecture/contexts/cobuilder-priority/boundary.yaml` records `provider_recovery/` and its edges.
**Evidence to check:**
- Inspect `provider_recovery/provider_recovery.test.ts` (post-answer reset case) and `docs/architecture/contexts/cobuilder-priority/boundary.yaml`.
**Scoring:**
- 1.0 — post-answer reset is tested and `boundary.yaml` is updated
- 0.5 — post-answer reset passes, but `boundary.yaml` is missing `provider_recovery`
- 0.0 — failures keep accumulating after normal answers

## Regression check

- All tests in `priority-dev/hosts/durable` pass (excluding Mac-only `bwrap` cases).
- `orchestrator_prompt.test.ts` passes after `agents/orchestrator.md` changes.

## Out of scope — do not penalise

- Automatic closing of `cannot go on` if the lead recovers later (closes when engineer answers, per `HANDOVER.md`)
- Stopping paid fallback models at a budget (slice 6)
- Live studio verification (slice 4)
