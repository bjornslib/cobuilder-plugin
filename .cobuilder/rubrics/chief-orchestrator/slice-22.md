# Rubric: Slice 22 — A rule of yours starts a co-orchestrator

Feature: chief-orchestrator
Epic: chief-orchestrator/C6
Slice goal: A proposal that fits a rule starts with no card. It gets the names of the rule only. A `DENY` rule refuses a proposal with the reason. Any other one shows a card.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — A card is skipped only for a rule that fits [CRITICAL]
**Must be true:** A rule fits an equal repo with each proposed secret. A fitting `DENY` refuses with the reason and no card. `ASK` or no rule shows a card.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- rules`.
- Test another repo, one extra secret, no rule, a `DENY` beside an `ALLOW`, a count over `perDay`, and a bad file.
- For the bad file, read the cause on the page. For `DENY`, read the tool answer and the card list.
**Scoring:**
- 1.0 — only a fitting `ALLOW` starts with no card, `DENY` shows no card and says why, and the page states the bad file
- 0.5 — the fit is right, but `perDay` or a bad file is not tested
- 0.0 — a proposal that does not fit starts with no press

### C2 — A rule start gives only the names of the rule [CRITICAL]
**Must be true:** The co-orchestrator gets the repo, secrets, and models of the rule. Code writes the start message as `priority.rule_start`.
**Evidence to check:**
- Run `secret_sharing/engineer_grant.test.ts`.
- Propose fewer secrets than the rule holds, and a goal with `secret:X`. Then start a lead with a name that the rule lacks.
- Try to place a `priority.rule_start` entry from a model, a post, a page answer, and Telegram.
**Scoring:**
- 1.0 — the names match the rule, the extra name waits, and no other source can place the entry
- 0.5 — the names are right, but the forged entry cases are not tested
- 0.0 — a model can give a name through a rule start

### C3 — Only you can write the Rules file [CRITICAL]
**Must be true:** No tool, route, or team lead writes `<store>.rules.json`, and no model reads it.
**Evidence to check:**
- List the tools and routes. From a sandbox launch of a team lead, try to read and write the file and the store.
- Search each model request of the test run for a rule id that only the file holds.
**Scoring:**
- 1.0 — no write path exists, the sandbox cannot reach it, and no model request holds it
- 0.5 — no tool writes it, but the sandbox check is not run
- 0.0 — a model or a team lead reads or writes the rules

### C4 — The limits still hold
**Must be true:** A rule start obeys the number, the shared repo list, and one start for one proposal. A `costTargetUsd` of the rule is set.
**Evidence to check:**
- Start over the number, with an unlisted repo, and with a host kill during the start. Read the new record.
**Scoring:**
- 1.0 — each limit holds, and the target is on the record
- 0.5 — one case is not tested
- 0.0 — a rule start passes the number or the list

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `rules_file/`, `orchestrator_start/propose_tool.ts`, `secret_sharing/engineer_grant.ts`. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- Stop and follow-up rules, and `stop_orchestrator` (slice 23)
- A page editor for the Rules file
