# Rubric: Slice 7 — One Reading for one session file

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E3
Slice goal: `uv run priority read <session-file>` prints one Reading with the digest, the steps, `host`, `dialect`, and `score_holds`, for a Claude Code file and for a Pi file, with no dialect flag. Only the digest brief can shrink. An over-budget interpreter brief gives an abstain. A bad file exits 1 before any model call
Test command: `uv run --project priority-dev pytest priority-dev/tests -q`

No test and no check of this slice reaches a live model. The tests replace `interpreter.digest_lm` and `interpreter.interpreter_lm` with a stub model (`DummyLM`, as `tests/support/digest_support.py` does).

## Criteria

### C1 — One Reading for a Claude Code file and for a Pi file [CRITICAL]
**Must be true:** `priority read <file>` parses the file once and prints one JSON object on stdout with `host`, `dialect`, `score_holds` (a boolean), `session_id`, `stop_kind`, `brief`, `digest` (or `digest_abstain`), `status`, `needs_human`, `priority`, `steps`, and `abstain`. For a Claude Code file `host` and `dialect` are `claude-code`. For a Pi file the dialect is `pi` and the host is `pi`; for an OMP file the host is `omp`. It exits 0. The model calls are two: Digest, then ProposeStop.
**Evidence to check:** `uv run --project priority-dev pytest priority-dev/tests/reading/test_read_session.py priority-dev/tests/cli/test_read_cli.py -q`; the cases use a Claude Code fixture, a Pi fixture, and an OMP fixture, parse stdout with `json.loads`, and count the model calls of the stub.
**Scoring:** 1.0 — all three files tested and the call count is two. 0.5 — the Reading is right but one host is untested. 0.0 — a field is missing or the output is not one JSON object.

### C2 — No dialect flag
**Must be true:** the command has no `--dialect` option. The dialect comes only from the file. A Pi file and a Claude Code file with the same arguments give the right dialect each.
**Evidence to check:** `uv run priority read --help` lists no dialect option; `uv run priority read x.jsonl --dialect pi` exits with a usage error (exit 2); the test that runs both files with the same arguments.
**Scoring:** 1.0 — no flag and both files detected. 0.0 — a flag exists, or a file needs help to be detected.

### C3 — Only the digest brief can shrink [CRITICAL]
**Must be true:** the digest brief is built with the digest model as the shrink model. The interpreter brief is built with no shrink model, with the new digest as the current run (`CURRENT RUN`). When the interpreter brief is over budget, the Reading has `abstain.reason == "brief_too_large"`, the exit is 0, and the interpreter makes no call. The stub counts one call (Digest) and no ProposeStop call and no Shrink call for the interpreter brief.
**Evidence to check:** the test that builds a session with a tool result over `BUDGET_CHARS` (160,000) and spies on `build_brief` (the first call has `shrink_lm` set, the second has `shrink_lm=None`) and on `Interpreter.__call__` (zero calls); `uv run --project priority-dev pytest priority-dev/tests/reading/test_read_session.py -q`.
**Scoring:** 1.0 — all four facts tested. 0.5 — the abstain is tested but not the shrink argument or the zero call. 0.0 — the interpreter brief can shrink, or an over-budget brief makes a ProposeStop call.

### C4 — A bad input exits 1 before any model call [CRITICAL]
**Must be true:** a missing file, an empty file, a file that is not JSONL or has no records, a missing or bad `--program`, and a bad `--open-question` file each exit 1 with one line on stderr and no JSON on stdout. No model factory is called: the stub model and `digest_lm` and `interpreter_lm` raise if used.
**Evidence to check:** `uv run --project priority-dev pytest priority-dev/tests/cli/test_read_cli.py -q`; read each case; run `uv run priority read /no/such/file.jsonl; echo $?` and read the output (stderr line, exit 1).
**Scoring:** 1.0 — all five bad inputs tested with the model guard. 0.5 — the file cases only. 0.0 — a traceback, a model call, or an exit other than 1.

### C5 — The fields that later slices need are right
**Must be true:** `score_holds` is `false` in this slice, because no `program-scores.json` exists yet. `stop_kind` is `question` with `--open-question` and `turn_end` without it. `--stop N` picks the stop. The digest is stored under `--log-dir` by the session id. `brief` names the brief that the interpreter read (`digest-current`, `digest-previous`, or `no-digest`). When the Digest call abstains, `digest` is null, `digest_abstain` holds the reason, and the interpreter still runs.
**Evidence to check:** the cases of `test_read_session.py`; `ls <log-dir>/digests` in the test temp folder.
**Scoring:** 1.0 — all five tested. 0.5 — three or four. 0.0 — fewer.

### C6 — `priority interpret` and `priority digest` are unchanged
**Must be true:** both commands keep their flags and their output. The dialect works there too: a Pi file gives a brief through both.
**Evidence to check:** `uv run --project priority-dev pytest priority-dev/tests/cli priority-dev/tests/interpreter -q`; `git diff` of their test files shows no assertion changed.
**Scoring:** 1.0 — unchanged. 0.0 — a flag or an output changed.

## Regression check
`uv run --project priority-dev pytest priority-dev/tests -q` passes, including `tests/transcripts/test_brief_hashes.py`. `uv run priority brief` prints the same text as before.

## Out of scope
- The lookup in `program-scores.json` and `program_scores.py` (slice 8). Here `score_holds` stays `false`.
- Scoring D1 on Pi stops (slice 9).
- The `priority_read` tool and the TypeScript queue that calls the command (slices 11 and 14).
- A live run of `priority read` against a real model.
