# Rubric: Slice 5 — Claude Code through the transcript writer

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E2
Slice goal: The brief builder reads only a priority transcript. A Claude Code session goes through `host_transcript_dialect.py`, `from_claude_code.py`, and `priority_dev_transcript_writer.py`, and the 56 scored briefs stay byte-identical. A Bash call of `priority read` and its result do not reach the next brief
Test command: `uv run --project priority-dev pytest priority-dev/tests -q`

The 56 scored stops are the holdout part of `priority-dev/fixtures/real/manifest-all.json`: 56 stops in 24 sessions, the set behind the 0.654 score of D1 (`priority-dev/probes/limit64k-report.md`). `priority-dev/fixtures/real/` is Git-ignored.

## Criteria

### C1 — The 56 scored briefs are byte-identical [CRITICAL]
**Must be true:** for each of the 56 stops, the text of `build_brief(read_transcript(path), stop=n).for_model()` has the same bytes as the text that the code before this slice gave. The hashes come from the old code, and the old code is the commit named in the hash file.
**Evidence to check:**
- Run `uv run --project priority-dev pytest priority-dev/tests/transcripts/test_brief_hashes.py -q -rs` on a machine that has `priority-dev/fixtures/real/`. The 56-stop case must run, not skip. A skip scores 0.0 on this criterion.
- Read `priority-dev/tests/transcripts/snapshots/brief-hashes-56.json`. It names `taken_at` (a commit before slice 5) and holds 56 keys over 24 sessions. Check the list against the manifest: `python3 -c "import json;m=json.load(open('priority-dev/fixtures/real/manifest-all.json'));print(sum(len(e['stops']) for e in m if e['part']=='holdout'))"` prints 56.
- Independent check: `git worktree add /tmp/e2-base <taken_at>`, hash the 56 briefs there with that tree's `build_brief` (no `previous`, no shrink model), and compare with the JSON. Then remove the worktree. Never use `git stash`.
**Scoring:** 1.0 — all 56 hashes match, the case ran, and the hashes match the old tree. 0.5 — all 56 match but the hash file was not taken from the old tree. 0.0 — one hash differs, the case skipped, or the file holds fewer than 56 stops.

### C2 — The committed fixtures give identical briefs on any machine [CRITICAL]
**Must be true:** every stop of each file of `priority-dev/fixtures/made-up/*.jsonl` that existed before this slice, and of `priority-dev/fixtures/run-3.jsonl`, gives a brief with the hash that the old tree gave. The five `brief-*.txt` snapshots and `run-3-stop-2.json` are unchanged.
**Evidence to check:** `uv run --project priority-dev pytest priority-dev/tests/transcripts/test_brief_hashes.py priority-dev/tests/brief -q`; `priority-dev/tests/transcripts/snapshots/brief-hashes-committed.json`; `git diff --stat -- priority-dev/tests/brief/snapshots` shows no change.
**Scoring:** 1.0 — all pass and no snapshot changed. 0.0 — a hash differs or a snapshot changed.

### C3 — The builder reads only a priority transcript, through the three named modules [CRITICAL]
**Must be true:** `build_brief` takes a `PriorityTranscript` and reads no file. A Claude Code file reaches it through `host_transcript_dialect`, `from_claude_code`, and `priority_dev_transcript_writer`. `brief/transcript.py` is gone. Every caller of `build_brief` (`cli.py`, `score_split.py`, `agreement_bar.py`, `replay_folder.py`, `train_set.py`, and the tests) passes a transcript.
**Evidence to check:** `grep -rn "build_brief(" priority-dev/src priority-dev/tests priority-dev/probes priority-dev/tools`; read the signature of `build_brief`; `ls priority-dev/src/priority/transcripts priority-dev/src/priority/brief`; `uv run priority brief priority-dev/fixtures/made-up/brief-plain.jsonl` prints the same text as `priority-dev/tests/brief/snapshots/brief-plain.txt`.
**Scoring:** 1.0 — all true. 0.5 — a test helper still passes a path through a shim that reads the file. 0.0 — the builder still opens a file, or `transcript.py` remains.

### C4 — A `priority read` call and its result do not reach the next brief
**Must be true:** a Bash `tool_use` whose command starts with `priority read` or `uv run priority read`, and the result of it, are absent from the brief. A Bash call of another command and its result stay. A tool result that sits in a user record with text stays in the brief of its call.
**Evidence to check:** `uv run --project priority-dev pytest priority-dev/tests/transcripts/test_from_claude_code.py -q`; the fixture `priority-dev/fixtures/made-up/brief-priority-read.jsonl`; run `uv run priority brief` on it and read the text.
**Scoring:** 1.0 — both forms of the command are dropped, and another command stays. 0.5 — one form only. 0.0 — the call or its result is in the brief.

### C5 — The modules have tests that run on real behaviour
**Must be true:** there are tests for `host_transcript_dialect` (a first line of `type: "session"`, with or without a leading `type: "title"` line, gives `pi`; any other file gives `claude-code`; an empty file raises), the writer (record order, `session_id` is the file stem), and `from_claude_code`. No test reaches a live model.
**Evidence to check:** `uv run --project priority-dev pytest priority-dev/tests/transcripts -q`; read the cases; `grep -rn "LLM_API_KEY\|digest_lm\|interpreter_lm" priority-dev/tests/transcripts`.
**Scoring:** 1.0 — all three modules covered and no live call. 0.5 — one module has no test. 0.0 — no test for the dialect or the writer.

## Regression check
`uv run --project priority-dev pytest priority-dev/tests -q` passes. The collected count is the count at the end of E0 plus the new tests, and no test was removed. `uv run priority interpret` and `uv run priority digest` print the same output for a stored transcript as before (the digest key is still the file stem for a Claude Code file).

## Out of scope
- The Pi and OMP adapter, and the `priority_read` tool call of Pi (slice 6).
- The digest store key on the session id of a Pi file (slice 6).
- `priority read` and `score_holds` (slices 7 and 8).
- Any TypeScript, any host code (slices 10 and later).
