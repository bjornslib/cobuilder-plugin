# Rubric: Slice 26 — A team lead starts knowing its role

Feature: priority-dev-board
Epic: priority-dev-board/E8
Slice goal: A lead with a bare task says whom it works for and how to reach another lead, and ends its stop with goal status, evidence, and next step.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core --workspace probes/board_seat`

## Criteria

### C1 — One authored prompt file for a team lead [CRITICAL]
**Must be true:** `priority-dev/agents/team_lead.md` gives the role, the goals, the process, and the tools. It names each priority tool that a lead has and no other one, and it states that a teammate wait is written as waiting on that member, not the engineer.
**Evidence to check:**
- Read the file.
- Run the test that compares its tool names with the registered tools.
**Scoring:**
- 1.0 — all four parts, and the tool test
- 0.5 — a part is thin, or no tool test
- 0.0 — no authored prompt

### C2 — Only the team lead gets it [CRITICAL]
**Must be true:** In RPC mode the lead has the prompt as a section. In print mode, which sub agents use, it is absent. The launch writes the file into the agent folder and follows no link there.
**Evidence to check:**
- Run the extension and launch tests.
**Scoring:**
- 1.0 — both modes and the link case tested
- 0.5 — one untested
- 0.0 — a sub agent gets it

### C3 — The adapter delivers it
**Must be true:** The harness adapter returns the prompt file, and the route and the launch name no new harness fact.
**Evidence to check:**
- Run the source test of slice 34.
**Scoring:**
- 1.0 — holds
- 0.5 — partly
- 0.0 — the route knows about prompts of Pi

### C4 — The live run shows it [CRITICAL]
**Must be true:** A live lead whose task says nothing of process states whom it works for and how to reach another lead, and ends its stop with goal status, evidence, and next step.
**Evidence to check:**
- Read docs/plans/priority-dev-board/live-e8/slice-26-record.md: the command, the output, and the times of the run.
- Check that no key, token, or secret value is in the record.
**Scoring:**
- 1.0 — the record holds output of a real run that shows each part
- 0.5 — the record shows part of it, or states it with no output
- 0.0 — no record, or a run with a stand-in model

## Regression check

- All tests that passed before this slice must still pass.

## Out of scope — do not penalise

- raise_blocker (slice 28)
- The orchestrator prompt (slice 27)
