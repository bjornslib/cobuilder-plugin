# Rubric: Slice 6 — A Pi or OMP session gives a brief

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E2
Slice goal: `uv run priority brief <pi-session.jsonl>` prints a stop brief of the active branch. A compaction or branch summary shows as a client line. A `priority_read` tool call and its result do not reach the brief. The digest store keys on the session id
Test command: `uv run --project priority-dev pytest priority-dev/tests -q`

The committed Pi and OMP fixtures sit in `priority-dev/fixtures/made-up/pi/` and `priority-dev/fixtures/made-up/omp/`. Each host has a made-up file and a redacted copy of a real session. Fixtures never hold a key, a real path, or real text.

## Criteria

### C1 — The brief holds only the active branch [CRITICAL]
**Must be true:** for a Pi file with a fork, `uv run priority brief` prints a brief of the branch that holds the leaf. The leaf is the last `message`, `compaction`, or `branch_summary` entry in file order. Text that only the other branch holds is absent. A `custom` entry, a `custom_message` entry, a system message, a `thinking` block, and a `priority.*` entry are absent. Tool calls (`toolCall`) show as tool items with their results.
**Evidence to check:** `uv run priority brief priority-dev/fixtures/made-up/pi/branched-session.jsonl`; `uv run --project priority-dev pytest priority-dev/tests/transcripts/test_from_pi.py priority-dev/tests/brief/test_pi_brief.py -q`; read the fixture to find the marker text of the dead branch and grep the output for it (must be absent) and for the marker of the live branch (must be present).
**Scoring:** 1.0 — only the live branch, and each dropped kind absent. 0.5 — the branch is right but one dropped kind leaks. 0.0 — text of the dead branch is in the brief.

### C2 — A compaction or branch summary is a client line [CRITICAL]
**Must be true:** a `compaction` entry and a `branch_summary` entry on the active branch give `client` records that hold their `summary` text. The brief shows that text where a client line shows today (`client_messages` and the stop boundary rules of `find_stops`).
**Evidence to check:** the test case in `test_from_pi.py` that builds the records and reads `kind == "client"`; the printed brief of the fixture.
**Scoring:** 1.0 — both entries tested and shown. 0.5 — one of the two. 0.0 — neither is a client line.

### C3 — A `priority_read` call and its result do not reach the brief [CRITICAL]
**Must be true:** a `toolCall` with `name == "priority_read"` and the `toolResult` of its `toolCallId` are absent from the brief. A call of another tool and its result stay. The next brief of a session that holds the call equals the brief of the same session without it.
**Evidence to check:** `uv run --project priority-dev pytest priority-dev/tests/brief/test_read_call_dropped.py -q`; the case that compares two fixtures, or one fixture before and after removing the two entries.
**Scoring:** 1.0 — dropped and the equality tested. 0.5 — dropped but no equality check. 0.0 — the call or its result is in the brief.

### C4 — The digest store keys on the session id
**Must be true:** `load_digest` and `save_digest` get the session id of the transcript: the header id of a Pi or OMP file, and the file stem of a Claude Code file. Two Pi files with the same file stem and different header ids keep two digests. The command line passes `transcript.session_id`, not `transcript.stem`.
**Evidence to check:** `uv run --project priority-dev pytest priority-dev/tests/reading/test_digest_store_session_id.py -q`; `grep -n "\.stem" priority-dev/src/priority/cli.py` finds no digest key.
**Scoring:** 1.0 — tested with equal stems. 0.5 — keyed on the id but not tested with equal stems. 0.0 — still the file stem.

### C5 — OMP and Pi files both read, and the fixtures are safe
**Must be true:** an OMP file (first line `type: "title"`, second line `type: "session"`) is named `pi` by `host_transcript_dialect` and `omp` by `host_name`. A Pi file is `pi` for both. Both give a brief. The committed fixtures hold no key and no real path.
**Evidence to check:** `uv run --project priority-dev pytest priority-dev/tests/transcripts -q`; `uv run priority brief priority-dev/fixtures/made-up/omp/session.jsonl`; `grep -rEn "sk-|ghp_|AKIA|/Users/" priority-dev/fixtures/made-up/pi priority-dev/fixtures/made-up/omp` prints nothing.
**Scoring:** 1.0 — both hosts read, and the grep is clean. 0.5 — one host reads. 0.0 — a fixture holds a key or real path, or the OMP file reads as `claude-code`.

## Regression check
`uv run --project priority-dev pytest priority-dev/tests -q` passes. `priority-dev/tests/transcripts/test_brief_hashes.py` still passes: the 56 scored briefs and the committed fixtures stay byte-identical (slice 5). `uv run priority brief` on a Claude Code fixture prints the same text as before.

## Out of scope
- `priority read`, the Reading fields, and the one-parse flow (slice 7).
- `score_holds` and `program-scores.json` (slices 8 and 9).
- Labelling Pi stops and scoring D1 on them (slice 9).
- The `priority_read` tool itself (slice 14). This slice only drops its trace from the brief.
- A client line for an assistant entry with `stopReason: "error"`.
