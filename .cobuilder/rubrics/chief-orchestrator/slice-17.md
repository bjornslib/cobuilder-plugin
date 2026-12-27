# Rubric: Slice 17 — The working list shows each co-orchestrator

Feature: chief-orchestrator
Epic: chief-orchestrator/C5
Slice goal: Each row shows the owner, the goal, and the next check. A finished one leaves the list and frees its place.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — A goal finishes only itself, and only when nothing runs [CRITICAL]
**Must be true:** `finish_goal` closes the calling co-orchestrator as `done` with no running lead and no open item. Else it answers with the reason.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- finish_goal`.
- Call it with a running lead, with an open item, and with neither. Pass the id of another goal as an extra argument.
- List the tools of the chief.
**Scoring:**
- 1.0 — two refusals with reasons, one close of the caller only, and the chief lacks the tool
- 0.5 — the refusals work, but the extra argument or the tool list is not tested
- 0.0 — a goal closes with work open, or one orchestrator closes another

### C2 — The next check follows the rule
**Must be true:** It is one hour after the later of the last activity and the host start. The turn that answers a follow-up is not activity.
**Evidence to check:**
- Run `stuck_follow_up/next_check.test.ts` with a fake clock.
- Test each activity: a lead start, a stop, a steer, a board post, and your input. Then test a plain turn.
**Scoring:**
- 1.0 — each of the five moves the check, a plain turn does not, and a host start gives one hour
- 0.5 — one activity or the start case is wrong or untested
- 0.0 — the time is not set, or does not move

### C3 — The working list shows each open co-orchestrator
**Must be true:** Each row shows the owner, the goal, and the next check. A closed one is not in the list.
**Evidence to check:**
- Read `GET /api/inbox` and the state, with two open and one closed.
**Scoring:**
- 1.0 — two rows with all three fields, and the chief is not a row
- 0.5 — a field is missing
- 0.0 — there is no list

### C4 — A finished one frees its place and stays closed
**Must be true:** After `done`, a confirm succeeds that the full number refused. A host restart does not restore it.
**Evidence to check:**
- Set the number to 1, finish one, restart the host, and confirm another card.
**Scoring:**
- 1.0 — the place is free, and no turn of the finished one runs
- 0.5 — the place is free only after the restart
- 0.0 — the place stays used, or the finished one returns

### C5 — The Working tab works
**Must be true:** The tab counts the rows, and a finished row leaves at the next read.
**Evidence to check:**
- Serve the real web page from a fake host, then finish one goal.
- Browser check with the ChromeDevTools MCP tools: take snapshots before and after, and read the console messages.
**Scoring:**
- 1.0 — the row, its next check, the count, and the empty text match `interaction-design.md`
- 0.5 — the row shows, but a field or the empty text is wrong
- 0.0 — the tab shows nothing

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `stuck_follow_up/`, `orchestrator_registry/`, `chief_inbox/`, `priority-dev/agents/co_orchestrator_part.md`, `engineer_channels/web_page/`. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- The follow-up and the stuck item (slice 18)
- Spend and target on a row (slice 20)
- A rule that stops a goal (slice 23)
