# Rubric: Slice 18 — E9 evaluate decides

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E9
Slice goal: `core/policy_execution` evaluates an action against `priority-policy.json`. Table tests over the golden readings pass: the first DENY wins, then ASK, then ALLOW, no match gives ASK, a question stop gives ASK, and an ALLOW needs the newest Reading with `score_holds`, no `needs_human`, and no abstain. Each decision holds the rule id, the policy hash, the action hash, and the state digest
Test command: `cd priority-dev && npm test --workspace core`

Sources: `docs/architecture/designs/priority-dev-pi-extension/contracts.md` "Policy", `priority-dev/docs/design/schemas.md` section 4, `priority-dev/docs/design/components.md` section 3.2, ADR-0053. Run commands from the repo root of the worktree.

## Criteria

### C1 — Rule order: first DENY, then ASK, then ALLOW [CRITICAL]
**Must be true:** when more than one rule matches an action, a DENY wins over an ASK and an ALLOW, and an ASK wins over an ALLOW. When no rule matches, the verdict is ASK. A rule that throws gives DENY, and the decision names that rule's id. The rule order inside the file does not change the verdict.
**Evidence to check:**
- `cd priority-dev && npm test --workspace core` passes, with table tests in `core/policy_execution/evaluate.test.ts` that give a policy object (the third argument of `evaluate`) with matching rules in several orders.
- A table row for each of: DENY plus ALLOW, ASK plus ALLOW, DENY plus ASK, no match, a throwing rule, and the same rules in reverse order.
- Mutation: make the first matching rule win. A test must fail. Restore the file.
**Scoring:**
- 1.0 — all six rows exist and the mutation fails a test.
- 0.5 — the order rule is tested, but the no-match or the throwing rule is not.
- 0.0 — the order rule is untested.

### C2 — The guards on ALLOW, over the golden readings [CRITICAL]
**Must be true:** the guards apply to an action that reaches the child (`reply`, `continue`, `continue_until`, `approve_permission`, `deny_permission`, `pick_option`, `approve_gate`, `send_feedback`, `interrupt`). Such an action on a stop of `stop_kind: question` gives ASK. Its ALLOW stands only when the Reading in the state is the newest Reading of the child, its `score_holds` is true, its `needs_human` is not true, and it has no abstain. A failed Reading has no result and never allows. A Reading with `score_holds` absent or false gives ASK. A Reading that is not the newest gives ASK. An action that reaches only the person (`ask_human`, `notify`, `snooze`, `dismiss`) keeps its section 4 verdict under every Reading. The guards turn an ALLOW into ASK. They never turn a DENY into an ASK, so a DENY rule still gives DENY. The table uses the files of `priority-dev/core/golden_readings/` (turn end, question stop, abstain, notify-only, failed, `score_holds: false`, no digest), read through `core/golden_readings/load_golden.ts`. The test does not keep a second copy of those readings.
**Evidence to check:**
- `core/policy_execution/evaluate.test.ts` reads the readings through `load_golden`. `rg -n "load_golden|core/golden_readings" priority-dev/core/policy_execution` shows it. `ls priority-dev/core/policy_execution` shows no JSON fixture of a Reading.
- A table with an `continue` action (starting verdict ALLOW) over each golden reading: only a reading that holds, is newest, needs no human, and has no abstain gives ALLOW. Each other case gives ASK, with its reason in the row name.
- A row for a Reading that is a held copy of the turn-end golden reading but not the newest (`state.newest` points to another Reading): ASK.
- A row for a DENY rule on a question stop: DENY.
- A row for `ask_human` over the `score_holds: false` reading: ALLOW, as section 4 sets.
- Mutation: remove the `score_holds` guard, and then the abstain guard. Each mutation must fail a test. Restore the file.
**Scoring:**
- 1.0 — every guard has a row, the table uses the golden readings, and both mutations fail a test.
- 0.5 — one guard has no row, or the table uses its own copies of the readings.
- 0.0 — the question-stop guard or the `score_holds` guard is untested.

### C3 — Each decision holds the four fields, and they are stable [CRITICAL]
**Must be true:** every decision has `verdict`, `rule_id`, `policy_hash`, `action_hash`, and `state_digest`. The same action, state, and policy give the same three hashes on every call. The action hash covers the kind and the payload, and it does not change with the order of the payload keys. It does not cover `author` (`schemas.md` section 4), so a human action and an orchestrator action with the same kind and payload have one hash. A different payload gives a different hash. The policy hash changes when the policy file changes, and its input covers the rule code identity as well as the file bytes. The state digest changes when the newest Reading changes. A no-match decision and a guard decision still carry a `rule_id` that says which part decided (for example a rule id, or a named default or guard id).
**Evidence to check:**
- Tests in `core/policy_execution/evaluate.test.ts` and `policy_file.test.ts`: two calls give equal hashes; payload key order does not change the action hash; `author` does not change it; a changed payload does; a changed policy file changes the policy hash; a changed Reading changes the state digest.
- Read `core/policy_execution/policy_file.ts`: the hash input includes the file content and a stated identity of the rule code (a version constant or a hash of the rule source).
- A test asserts that all four fields are non-empty strings for an ALLOW, an ASK, a DENY, a no-match, and a guard decision.
**Scoring:**
- 1.0 — all properties are tested, and the policy hash covers file and rule code.
- 0.5 — the policy hash covers the file only, or `author` handling is untested.
- 0.0 — a hash is unstable, or a field is missing from a decision.

### C4 — The starting policy file matches `schemas.md` section 4
**Must be true:** `priority-dev/core/policy_execution/priority-policy.json` is data (`version: 1` and a list of rules with unique ids, kinds, an optional condition, and a verdict). Every action kind in the `ActionKind` type has a verdict from section 4, which a table test checks for each kind, with the guards switched off by a holding, newest Reading:
- ALLOW: `continue`, `deny_permission`, `ask_human`, `snooze`, `dismiss`, `notify`.
- ASK: `reply` (ALLOW only for a fact already in the transcript, when the payload says so), `continue_until`, `approve_gate`, `send_feedback`, `interrupt`.
- `approve_permission`: ALLOW for a read-only tool, ASK for another tool, and DENY for a command on the shell deny list. The file holds at least one named deny-list example that the test uses.
- `pick_option`: ALLOW for the agent's own recommendation at low risk, otherwise ASK.
A file with a duplicate rule id, an unknown verdict, an unknown kind, or a wrong `version` fails to load with an error, and `evaluate` never runs on it.
**Evidence to check:**
- `cat priority-dev/core/policy_execution/priority-policy.json`, then compare each kind with `priority-dev/docs/design/schemas.md` section 4.
- `rg -n "ActionKind" priority-dev/core/policy_execution/evaluate.ts` and a test that every member has at least one rule in the file.
- `policy_file.test.ts` has a case for each of the four bad files.
**Scoring:**
- 1.0 — every kind matches section 4, the conditional rules are tested on both sides, and the four bad files fail to load.
- 0.5 — one kind differs without a stated reason, or one conditional rule is tested on one side only, or only some bad files are tested.
- 0.0 — a kind has no rule, or a verdict contradicts section 4 with no reason recorded in a comment next to the rule.

### C5 — `evaluate` is pure and lives in the core
**Must be true:** `evaluate(action, state, policy?)` reads no file, no clock, and no process. The loader in `policy_file.ts` is the only code that reads the file, and `evaluate` takes the loaded policy. Nothing in `core/policy_execution` imports a host engine. The policy tests run in the `core` workspace and do not need a model, a network, or `priority-dev/.env`. No other module outside `core/policy_execution` decides a verdict.
**Evidence to check:**
- `rg -n "Date\\.now|new Date\\(|setTimeout|child_process|node:fs|readFileSync|process\\.env|fetch\\(" priority-dev/core/policy_execution/evaluate.ts` prints nothing.
- `rg -n "from ['\"](claude-code|react|ink|@earendil-works|@oh-my-pi)" priority-dev/core --glob '!node_modules'` prints nothing.
- `cd priority-dev && npm test --workspace core` passes with no network.
- `cd priority-dev/core && npx tsc --noEmit -p .` passes.
- `wc -l priority-dev/core/policy_execution/*.ts` shows each file near 200 lines or fewer.
**Scoring:**
- 1.0 — all five checks hold.
- 0.5 — one gap, such as `evaluate` reading the policy file itself, or one file over the size limit.
- 0.0 — `evaluate` uses a clock, a process, or an engine.

## Regression check
- All tests that passed before this slice pass: `cd priority-dev && npm test --workspaces`, `claude plugin test priority-dev/hosts/claude-code`, and `uv run --project priority-dev pytest priority-dev/tests -q`.
- No golden file changes. If a golden file must change, the validator reads why, and the card and draft tests of slice 10 still pass.
- Files outside the slice scope stay unchanged: `priority-dev/src/`, `priority-dev/hosts/`, `priority-dev/probes/`, `plugins/`.

## Out of scope — do not penalise
- The orchestrator: the child hook, the advisor, the notifier, and the attention items (slice 19).
- The actuator, the authorization record, the draft hash check, the second `evaluate` before a send, and the idempotent send (slice 20).
- Any use of `evaluate` by the Pi package or the Claude Code plugin. No host calls it in this slice.
- A rule on the `author` field beyond carrying it in the action. A human-authored action may get the same verdict as an orchestrator action.
- The action `set_priority_hint`, if the `ActionKind` type of this slice does not list it.
- The parse of a shell command (tree-sitter) for the deny list. A starting list of named commands is enough.
