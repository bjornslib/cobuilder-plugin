# Rubric: Slice 1: A name that only the model wrote starts nothing

Feature: openrig-borrowings
Epic: openrig-borrowings/E0
Slice goal: A task that names a secret or a repo that the newest engineer input does not name opens no process, reads no vault file, and says what is missing.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

## Criteria

### C1: A model-only secret is refused [CRITICAL]
**Must be true:** The model writes `secret:OTHER` and the engineer input does not. No process opens. No vault file of OTHER is read. The tool result names OTHER. `teamLeads()` stays empty.
**Evidence to check:**
- Run the test command. Find the test that drives the real oversight host and the real route with a fake `openProcess`.
- Delete the check in the source, run that test, and see it fail. Restore the source.
**Scoring:**
- 1.0: every part is asserted, and the test fails without the check
- 0.5: only the tool result is asserted
- 0.0: the process opens, or the test cannot fail

### C2: A model-only repo gives no token [CRITICAL]
**Must be true:** With a repos folder set, the model writes `repo:someone/else` and the engineer input does not name it. No git command runs, no process opens, and the GitHub token name is not read.
**Evidence to check:**
- Read and run the repo case. Check that no git argv and no token vault read happens.
**Scoring:**
- 1.0: no git run, no token read, and the result names the repo
- 0.5: the process does not open but git runs first
- 0.0: the token reaches the launch

### C3: Named grants still arrive
**Must be true:** A secret or a repo that the engineer input names reaches the launch, also when the task of the model leaves the secret out. A repo name matches without regard to case.
**Evidence to check:**
- Run the tests of `secret_names_of_turn.test.ts` and read them.
**Scoring:**
- 1.0: web and Telegram inputs, the left-out name, and a repo case all pass
- 0.5: one of them is missing
- 0.0: a named secret no longer arrives

### C4: A follow-up from a stop keeps the newest input
**Must be true:** A team lead that the orchestrator starts while it answers a stop may use the names of the newest engineer input. It may not use names of an older input or of a team lead stop.
**Evidence to check:**
- Read the tests for a start in a stop turn, with the name in the newest input, in an older input, and in the stop text.
**Scoring:**
- 1.0: all three cases are asserted
- 0.5: the stop text case is missing
- 0.0: a name from a stop is granted

## Regression check

- All tests that passed before this slice still pass, except the two that pinned the old rule. RED replaces those two with the new rule, and no other test changes.

## Out of scope: do not penalise

- Saving or restoring team leads (slices 2 to 4).
- A new UI for refused grants.
