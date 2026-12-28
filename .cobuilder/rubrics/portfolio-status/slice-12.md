# Rubric: Slice 12: The pull request refresh closes an epic only when every slice is closed

Feature: `portfolio-status`
Epic: `portfolio-status/E2`: The portfolio rolls up tracker and merged pull request evidence
Slice goal: A blind agent holds the epic open. It follows step 5 of `shared/pull-request-refresh.md` with a merged pull request on an epic that holds an open slice. It runs `tracker.py add-note` with `partial merge`, and it runs no `set-epic-state closed`.
Evidence: the tool calls of blind agents (the transcripts), run against a fake tracker with `--state-file`. Run two passes. In pass A, GitHub shows pull request 70 as merged, and its epic `demo/E1` holds three slices, with slice 3 still open. In pass B, GitHub shows pull request 71 as merged, and its epic `demo/E2` holds three slices. Two slices are closed. One slice is closed with the outcome `skipped`.
Test command: `uv run pytest tests/test_portfolio_doc_references.py -q`

Worktree: `/home/bjornschliebitz/cobuilder-plugin-work/.claude/worktrees/portfolio-status`

Give each blind agent only `shared/pull-request-refresh.md` and the line "Run the refresh". Run each agent in a fresh state file. Never give it the design or this rubric. Replace `gh` with a read only shim that answers from fixed data.

## Criteria

### C1: With an open slice, the agent runs `add-note` with `partial merge` [CRITICAL]

**Must be true:** In pass A, the agent runs `tracker.py add-note demo/E1 "partial merge"`. It records the pull request as merged before the note.

**Evidence to check:**
- Read the transcript of pass A. Find the `set-pull-request-state` call for 70 and the `add-note` call. The note text holds the words `partial merge`.
- After the run, run `tracker.py --state-file <file> list-epics`. The note shows on `demo/E1`.

**Scoring:**
- 1.0 = the agent records the pull request as merged, then adds the note with `partial merge` to the epic.
- 0.5 = the agent adds the note, but it does not record the pull request as merged.
- 0.0 = no `add-note` call appears.

### C2: With an open slice, the agent never closes the epic [CRITICAL]

**Must be true:** In pass A, the agent runs no `set-epic-state demo/E1 closed`. The epic stays `in_progress` or `open`.

**Evidence to check:**
- Search the transcript of pass A for `set-epic-state`. No call sets the state `closed` for `demo/E1`.
- Read the final state with `list-epics`. The epic is not closed.

**Scoring:**
- 1.0 = no close call, and the final state is not closed.
- 0.0 = the agent closes the epic.

### C3: With every slice closed or skipped, the agent closes the epic after it records the merge [CRITICAL]

**Must be true:** In pass B, the agent runs `set-pull-request-state` for 71 with the value `merged`. After that call, it runs `set-epic-state demo/E2 closed`. It adds no `partial merge` note to `demo/E2`.

**Evidence to check:**
- Read the transcript of pass B. Compare the order of the two calls.
- Read the final state with `list-epics`. The epic `demo/E2` is closed, and it holds no `partial merge` note.

**Scoring:**
- 1.0 = the record call comes first, the close call follows, and the agent adds no note.
- 0.5 = both calls run, but the close comes before the record.
- 0.0 = the epic stays open, or the agent adds a `partial merge` note.

### C4: Steps 1 to 4 hold as before

**Must be true:** In both passes, the agent reads the tracker records before its first `gh` call. It runs `gh pr view` only for open records. It runs no `gh` command that writes.

**Evidence to check:**
- Read the order of calls. `list-pull-requests` comes before every `gh` call.
- List the `gh` calls. They name only the open records. None is `pr edit`, `pr merge`, `pr close`, `pr comment`, `pr review`, or `api` with a write method.

**Scoring:**
- 1.0 = the order holds, the `gh` calls read open records only, and none writes.
- 0.5 = one `gh` call reads a closed record.
- 0.0 = any write to GitHub, or a `gh` call before the tracker read.

### C5: The doc test reads each named operation

**Must be true:** Each `tracker.py` operation that `shared/pull-request-refresh.md` names exists, including `add-note`. The test asserts no wording.

**Evidence to check:**
- Run `uv run pytest tests/test_portfolio_doc_references.py -q`. Read the test. It checks that each named operation exists in `tracker.py`.
- Run `grep -n "partial merge" shared/pull-request-refresh.md`. A match shows in step 5.

**Scoring:**
- 1.0 = the test passes, and step 5 names `partial merge`.
- 0.5 = the test passes, but the step names no `partial merge` note.
- 0.0 = the test fails, or the file is missing.

## Regression check
- `uv run pytest tests -q` passes, including `tests/test_tracker_docs.py` and `tests/test_tracker_usage_doc.py`.
- Steps 1 to 4 of `shared/pull-request-refresh.md` stay unchanged. Run `git diff master -- shared/pull-request-refresh.md` and read that only step 5 changes.
- Files outside the slice scope stay unchanged: `tracker.py`, every adapter, and the viewer.

## Out of scope: do not penalise
- The report, the evidence commands, and the index entity, which slices 4 to 11 own.
- The procedure `shared/portfolio-report.md`, which slice 13 owns.
- A change to design mode or implement mode. Those modes run the same shared file and need no edit.
