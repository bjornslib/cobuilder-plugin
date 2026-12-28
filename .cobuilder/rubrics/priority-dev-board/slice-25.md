# Rubric: Slice 25 — The model key is not in a team lead shell

Feature: priority-dev-board
Epic: priority-dev-board/E5
Slice goal: A sandboxed lead calls its model, and its shell finds no model key.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core --workspace probes/board_seat`

## Criteria

### C1 — The key is not in the launch environment [CRITICAL]
**Must be true:** For a sandboxed team lead, pi starts with no model key in its environment or arguments, and the key arrives on file descriptor 3. A process that pi starts finds no key.
**Evidence to check:**
- Run the launch script tests with a fake pi.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — holds, with no test
- 0.0 — does not hold

### C2 — Pi still gets the key [CRITICAL]
**Must be true:** The extension registers the key for its provider, reads the pipe once, and a session with no pipe (a sub agent) registers nothing and does not fail.
**Evidence to check:**
- Run the extension tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one case fails
- 0.0 — does not hold

### C3 — The other launches are unchanged
**Must be true:** An inspector and a git command get the environment that they got before. Vault secrets and the GitHub token still reach a lead.
**Evidence to check:**
- Run the launch tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one case changes
- 0.0 — secrets are lost

### C4 — The debugger signal is ignored
**Must be true:** The extension ignores SIGUSR1.
**Evidence to check:**
- A test or a read of the code.
**Scoring:**
- 1.0 — holds
- 0.5 — -
- 0.0 — does not hold

## Regression check

- All tests that passed before this slice must still pass.

## Out of scope — do not penalise

- A team lead with no sandbox
- A boundary against a lead that attacks the machine
- A live run: recorded separately
