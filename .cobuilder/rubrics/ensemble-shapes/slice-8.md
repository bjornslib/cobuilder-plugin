# Rubric: Slice 8 — One call takes a team lead down

Feature: ensemble-shapes
Epic: ensemble-shapes/S3
Slice goal: Its turn and process stop, its items close, and the result names what is not merged. A restart starts it again on its session.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Take-down stops turn and process and closes open items [CRITICAL]
**Must be true:** Calling `take_down_team_lead` ends the lead's RPC process and any marked child processes (`endProcesses` + `killMarked`), cancels active provider recovery timers, closes open attention items for that `childId` with a recorded closing reason, and returns `{ stopped: true, closedItems, unmerged }`.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- take_down_tool rpc_team_lead_route`.
- Verify a running turn and process terminate, open gate/question items close in `priority.closed_item`, and `process_exit` does not re-open an exit item after an intentional take-down.
**Scoring:**
- 1.0 — turn, marked processes, recovery timers, and open items all terminate cleanly with zero stray exit items
- 0.5 — process stops, but marked sub-processes or open attention items are left open
- 0.0 — process stays alive or triggers a false `process-exit` alert

### C2 — Unmerged work is reported and session survives for restart [CRITICAL]
**Must be true:** The result reports any unmerged branch and commit count (`unmerged: { branch, aheadBy }`) when commits exist ahead of the base/default branch. Take-down preserves the session file and sets no `noRestart`, so `restart_team_lead` resumes on the exact same session.
**Evidence to check:**
- Test take-down on a repo lead with unmerged commits, verify `unmerged` matches branch and count, then call `restart_team_lead` and verify the same `sessionFile` and session id resume.
**Scoring:**
- 1.0 — unmerged branch/count accurate and restart resumes the preserved session
- 0.5 — restart works, but unmerged commit reporting is incomplete or untested
- 0.0 — session is deleted, `noRestart` blocks restart, or unmerged work is unreported

### C3 — Take-down is idempotent and scoped to the calling orchestrator
**Must be true:** Taking down an already-stopped lead or unknown id returns a clean result or error without crashing, and calls `saveWip` hook before killing the process.
**Evidence to check:**
- Run double take-down and unknown `childId` cases in `take_down_tool.test.ts`.
**Scoring:**
- 1.0 — idempotent on stopped leads, refuses unknown ids, invokes WIP hook before kill
- 0.5 — works once, fails on repeat take-down
- 0.0 — crashes host on stopped lead

## Regression check

- All existing `stop_delivery/` and `team_lead_registry/` tests pass.
- `orchestrator_prompt.test.ts` passes with `take_down_team_lead` documented.

## Out of scope — do not penalise

- Full detached WIP snapshot mechanics for uncommitted files (slice 11)
- Co-orchestrator take-down (`chief-orchestrator` slice 6)
