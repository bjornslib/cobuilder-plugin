# Rubric: Slice 4: After a restart, missed work and lost steers are found

Feature: openrig-borrowings
Epic: openrig-borrowings/E1
Slice goal: A missed stop is admitted once, a cut off run gives one message, and a lost steer is reported.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

## Criteria

### C1: A missed stop is admitted once [CRITICAL]
**Must be true:** A session file that gained a finished run while the host was down gives one `child.reading` input. A second restart gives no second input.
**Evidence to check:**
- Read and run the restart-twice test.
**Scoring:**
- 1.0: one input after two restarts
- 0.5: one input, with no second restart test
- 0.0: none, or two

### C2: A cut off run is told once [CRITICAL]
**Must be true:** A session file whose newest message is a tool call with no result, or has stop reason `aborted`, gives one host input that says the run was cut off. It holds no team lead text as an instruction. It reads no stop with the model.
**Evidence to check:**
- Read and run the test. Check that `priority read` is not called.
**Scoring:**
- 1.0: one input, no model call, and no repeat
- 0.5: a repeat after a second restart
- 0.0: no message, or a model reads the cut off run

### C3: Entries that Pi adds are not new work
**Must be true:** A settings entry that Pi appends at resume, such as `thinking_level_change`, gives no input.
**Evidence to check:**
- Read the test that appends such an entry to the fixture.
**Scoring:**
- 1.0: the entry is ignored
- 0.5: not tested
- 0.0: it causes an input

### C4: A lost steer is reported and can be sent again [CRITICAL]
**Must be true:** A steer marked sent, whose text no user message after the saved stop holds, gives one host input. Its authorization record is retired, so the same steer can be sent. A steer that the file holds gives nothing. A second restart adds nothing.
**Evidence to check:**
- Read and run the three tests: lost, delivered, and restart twice.
**Scoring:**
- 1.0: all three hold
- 0.5: the report works, but a resend is still refused as a duplicate
- 0.0: the lost steer stays marked sent with no report

## Regression check

- All tests that passed before this slice still pass.

## Out of scope: do not penalise

- Sending a continue message by itself. The orchestrator or the engineer decides.
