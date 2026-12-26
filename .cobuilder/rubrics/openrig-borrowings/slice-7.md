# Rubric: Slice 7: A session file that is a link reads nothing

Feature: openrig-borrowings
Epic: openrig-borrowings/E1
Slice goal: A team lead that replaces its session file with a link gets an error, and no text of the target leaves the machine.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

## Criteria

### C1: A link reads nothing [CRITICAL]
**Must be true:** The session file is a link to a file that holds a marker word. A stop, the session transcript tool, and the sent-once check each fail with a message that names the session file. The marker appears in no host input, no tool result, no store document, and no `priority read` call.
**Evidence to check:**
- Read and run the test that uses a real link and runs the real read command. Run it on Linux.
- Search the store bytes of the test for the marker.
**Scoring:**
- 1.0: all three readers are tested with a real link, and the store is searched
- 0.5: one reader is missing, or the link is faked
- 0.0: the marker reaches any of them

### C2: No window between check and read [CRITICAL]
**Must be true:** The open that reads the file refuses a link by itself. No code path tests the file and then reads it with a command that follows links. No other code reads a session file.
**Evidence to check:**
- Run `grep -rn '"cat"' priority-dev/hosts/durable --include=*.ts` and read each hit. None reads a session file.
- Read the read command in the source.
**Scoring:**
- 1.0: one read path, and its open refuses a link
- 0.5: the open refuses a link, but a second read path stays
- 0.0: a test followed by `cat`

### C3: The reading comes from a copy that no team lead can write
**Must be true:** `priority read` reads a copy in a folder that no sandbox of a team lead binds. The copy is made with the same safe open.
**Evidence to check:**
- Read the test that records the path that `priority read` gets, and compare it with the sandbox binds.
**Scoring:**
- 1.0: the path is outside every bind, and the copy refuses a link
- 0.5: the copy exists, but inside a bound folder
- 0.0: `priority read` gets the file of the team lead

### C4: A pipe or a missing file fails at once
**Must be true:** A named pipe or a folder in place of the session file fails within the read timeout and does not hang the host.
**Evidence to check:**
- Read and run the pipe test.
**Scoring:**
- 1.0: a pipe and a folder both fail fast
- 0.5: one is tested
- 0.0: the read waits for the timeout or hangs

## Regression check

- All tests that passed before this slice still pass. A fake that answered `cat` may answer the new read command instead.

## Out of scope: do not penalise

- Links inside the work folder of a team lead.
- The reads of vault files and the `.env`.
- A run with no sandbox.
