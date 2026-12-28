# Rubric: Slice 23 — Your rules decide a stop and a follow-up

Feature: chief-orchestrator
Epic: chief-orchestrator/C6
Slice goal: The chief stops a co-orchestrator alone only where a rule allows it. A rule can turn follow-ups off.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — The chief stops a goal alone only where a rule allows it [CRITICAL]
**Must be true:** `stop_orchestrator` stops with no press only for `ALLOW`. No rule or `ASK` stops nothing until you act. `DENY` and a broken file stop nothing.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- stop_orchestrator`.
- Call the tool under each of the five cases, and count the running goals.
**Scoring:**
- 1.0 — only `ALLOW` stops with no act of yours, and each other case is answered with the reason
- 0.5 — `ALLOW` and no rule work, but `DENY` or a broken file is not tested
- 0.0 — the chief stops a goal that no rule allows

### C2 — Only the chief has the tool, and a rule stop is a full stop [CRITICAL]
**Must be true:** A co-orchestrator lacks the tool. It cannot stop the chief. An allowed stop does everything that your stop does.
**Evidence to check:**
- List the tools of each role, and call the tool with the chief id.
- After an allowed stop, run the checks of slice 6 on processes, items, and restart.
**Scoring:**
- 1.0 — all hold
- 0.5 — the tool lists are right, but the full stop is not checked
- 0.0 — a co-orchestrator stops a goal, or a stopped goal runs again

### C3 — A follow-up rule turns follow-ups off
**Must be true:** With `DENY` for `follow-up`, no follow-up goes. With no rule, it goes as before.
**Evidence to check:**
- Run `stuck_follow_up/follow_up_timer.test.ts` with each file.
**Scoring:**
- 1.0 — both hold, also after a change of the file with no restart
- 0.5 — the change needs a restart
- 0.0 — the rule has no effect

### C4 — The chief prompt names the tool
**Must be true:** `chief_part.md` names `stop_orchestrator`, and no other prompt does.
**Evidence to check:**
- Run the prompt test of board E8 for each role.
**Scoring:**
- 1.0 — the test passes for each role with the new tool
- 0.5 — the name is added, but no test checks it
- 0.0 — the prompt does not name it

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `orchestrator_start/stop_orchestrator.ts`, `rules_file/`, `stuck_follow_up/`, `priority-dev/agents/chief_part.md`. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- Start rules (slice 22)
- A rule for a cost target stop
