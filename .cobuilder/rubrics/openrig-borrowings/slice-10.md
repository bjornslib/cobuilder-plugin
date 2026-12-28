# Rubric: Slice 10 — A session file that is a link reads nothing

Feature: openrig-borrowings
Epic: openrig-borrowings/E2
Slice goal: A team lead that replaces its session file with a link gets an error. No text of the target reaches a model, the store, or the page. With `--team-leads local`, this keeps the files of the host out.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`. The tests run real programs on Linux.

## Criteria

### C1 — A link reads nothing, at each reader [CRITICAL]
**Must be true:** The session file is a link to a file with a marker. The stop read, the session transcript tool, and the sent-once check each give an error. The sent-once check then sends nothing, and the reply says why. The marker reaches no model request, store file, or page route.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- session_read child_reading session_transcript steer_sent_once`
- Each reader has a link case. The sent-once case counts the lines that the route received. Search the store file and `GET /api/state` for the marker.
**Scoring:**
- 1.0 — all three readers refuse, and the search finds nothing
- 0.5 — only the read function is tested
- 0.0 — the marker appears anywhere

### C2 — A pipe and a swap read nothing [CRITICAL]
**Must be true:** A named pipe gives an error and the call returns. A file that is swapped for a link during the read never gives the target text.
**Evidence to check:**
- Run the `session_read` tests. One swaps the file in a loop while the host reads.
- The pipe test has a time limit.
**Scoring:**
- 1.0 — both attacks fail, tested with real programs
- 0.5 — the swap is not tried
- 0.0 — the call hangs, or the target is read

### C3 — `priority read` sees only a copy of the host [CRITICAL]
**Must be true:** The stop reader opens a copy under `<jobsRoot>/.host/<childId>/`. No sandbox binds that folder. A team lead cannot replace its session folder.
**Evidence to check:**
- Run the `stop_reader_launch` test. Read the path that the reader gets.
- From inside a real team lead sandbox, try to write `.host` and to move the session folder.
**Scoring:**
- 1.0 — both attacks fail, and the reader gets the copy
- 0.5 — proven from the argv only
- 0.0 — the reader opens the file of the team lead

### C4 — No other host path reads a session file
**Must be true:** Each host read of a session file goes through the safe read.
**Evidence to check:**
- `grep -rnE '"(cat|head|tail)"' priority-dev/hosts/durable --include=*.ts --exclude=*.test.ts` shows no session file read.
- A link set before host open makes each startup path report an error and keep running.
**Scoring:**
- 1.0 — no other read, and the host stays up
- 0.5 — a test helper path or a second reader is left
- 0.0 — a product path still follows a link

### C5 — A normal session file still works
**Must be true:** A stop is read once, the transcript tool returns lines, and a sent steer is found. A missing file gives a stated error.
**Evidence to check:**
- Run the route, transcript, and sent-once tests, with a local machine and a fake ssh machine.
**Scoring:**
- 1.0 — all pass
- 0.5 — one reader is not exercised
- 0.0 — a normal read fails

## Regression check

- All tests that passed before this slice still pass. A test that pinned a `cat` command now pins the safe read.
- A new edge to `stop_delivery/session_read.ts` is in `docs/architecture/contexts/cobuilder-priority/boundary.yaml`.
- Files outside this scope stay unchanged, apart from tests and test support: `stop_delivery/`, `transcript_lookup/session_transcript_tool.ts`, `steer_delivery/steer_sent_once.ts`.

## Out of scope — do not penalise

- The own session view and a read from a line number (slice 25)
- Lost steers and missed work (slice 14)
- A team lead that writes false text in its own session file
