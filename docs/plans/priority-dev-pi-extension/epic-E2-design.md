# Epic E2: Priority transcript

Feature: priority-dev-pi-extension
Epic ID: E2

Grounded in `03-program-design.md` (E2 files and signatures), `02-architecture.md`, and `contracts.md` ("Priority transcript"). Paths are from the repo root. "Today" means the tree at the end of E0.

## Scope and Intent

The brief builder reads one Claude Code JSONL file today. This epic puts one shape between the session file and the brief: the priority transcript.

- Slice 5 moves the Claude Code read behind that shape. The 56 scored briefs stay byte-identical. A Bash call of `priority read` and its result stop reaching the next brief.
- Slice 6 adds the Pi and OMP adapter. `uv run priority brief <pi-session.jsonl>` prints the stop brief of the active branch. The digest store keys on the session id.

Not in this epic: `priority read` (E3), `score_holds` (E4), any TypeScript.

## Files Touched

All under `priority-dev/`. New files are marked.

| Path | Slice | Change |
|---|---|---|
| `src/priority/transcripts/__init__.py` (new) | 5 | `read_transcript(path)` |
| `src/priority/transcripts/host_transcript_dialect.py` (new) | 5 | `host_transcript_dialect`, `host_name`, `SessionFileError` |
| `src/priority/transcripts/priority_dev_transcript_writer.py` (new) | 5 | Record types, `PriorityTranscript`, `write` |
| `src/priority/transcripts/from_claude_code.py` (new, from `brief/transcript.py`) | 5 | Read part of `transcript.py`; drops `priority read` calls |
| `src/priority/brief/find_stop.py` (new) | 5 | `find_stops`, `find_ask`, `collect_after_stop`, `is_bare_continue`; works on priority records |
| `src/priority/brief/transcript.py` | 5 | Deleted. Nothing is left in it |
| `src/priority/brief/builder.py` | 5 | Takes a `PriorityTranscript`; `session_id` from the transcript |
| `src/priority/cli.py` | 5 | `brief`, `interpret`, `digest` call `read_transcript` |
| `src/priority/evaluation/score_split.py`, `evaluation/judge/agreement_bar.py`, `replay/replay_folder.py`, `optimiser/train_set.py` | 5 | Every `build_brief(path…)` call becomes `build_brief(read_transcript(path)…)` |
| `src/priority/transcripts/from_pi.py` (new) | 6 | Active branch of a Pi or OMP file |
| `src/priority/reading/digest_store.py` | 6 | The callers pass the session id of the transcript |
| `fixtures/made-up/brief-priority-read.jsonl` (new) | 5 | Claude Code session that holds a Bash `priority read` call |
| `fixtures/made-up/pi/*.jsonl`, `fixtures/made-up/omp/*.jsonl` (new) | 6 | Made-up and redacted sessions (see Test Plan) |
| `tests/transcripts/` (new folder) | 5, 6 | Tests for the four modules, the hashes, and `snapshots/` |
| `tests/brief/test_pi_brief.py`, `test_read_call_dropped.py` (new) | 6 | End state of slice 6 |
| `tests/reading/test_digest_store_session_id.py` (new) | 6 | The key |
| `tests/support/brief_support.py` and every test that calls `build_brief(path)` | 5 | Wrap the path in `read_transcript`. Mechanical. See Risks |

The path `priority-dev/fixtures/made-up/` follows `03-program-design.md` and the folder that the existing made-up fixtures use. The existing tests find it through `FIXTURES` in `probe_support.py`.

## Types & Signatures

As in `03-program-design.md`. Two additions.

```python
# transcripts/host_transcript_dialect.py
def host_transcript_dialect(path: Path) -> Dialect:
    """Skips leading `type: "title"` lines. The first other line decides:
    `type == "session"` is "pi". Anything else is "claude-code".
    An empty file, a file with no JSON line, or a file with no record raises SessionFileError."""

# brief/find_stop.py  (same logic as today, on PriorityTranscript.records)
def find_stops(records: Sequence[TranscriptRecord]) -> list[int]: ...
def find_ask(records, target_idx) -> tuple[int | None, str, int]: ...
def collect_after_stop(records, target_idx, is_last_stop) -> tuple[list[AfterLine], int]: ...
```

Record shapes follow `contracts.md`. `AgentRecord.blocks` hold the Claude Code block dicts, so `builder.py` reads `block["type"]`, `block["id"]`, `block["name"]`, `block["input"]`. The Pi adapter converts a `toolCall` block (`id`, `name`, `arguments`) to that dict shape, with `input` set to `arguments`. It drops `thinking` blocks.

## Slice Decomposition

### Slice 5: Claude Code through the transcript writer

1. RED records the byte baseline before any E2 code exists (see Test Plan). It stores the hashes and the base commit.
2. `from_claude_code.py` takes `read_records`, `collect_tool_results`, `_extract_blocks`, and `classify_records`. It emits priority records:
   - `human`, `client`, and `agent` as `classify_records` gives them today, in the same order. It computes `mid` as today.
   - One `tool_results` record for each user record that holds a `tool_result` block. This includes a mixed user record (text plus tool results). Today `collect_tool_results` indexes such a record, although `classify_records` calls it `human`. The adapter emits its `tool_results` record before its `human` record. Neither `find_stops`, `collect_after_stop`, nor `find_ask` reads a `tool_results` record, so no stop moves. `collect_tool_results` takes one user record, not the whole list, so the adapter emits one ordered record per user record.
   - It drops each Bash `tool_use` whose `command` starts with `priority read` or `uv run priority read` (after stripping), and the `tool_result` of that `tool_use_id`. Only the prefix forms drop: `cd … && uv run priority read` stays. A user record whose only result was dropped emits no `tool_results` record.
3. `priority_dev_transcript_writer.write` builds the `PriorityTranscript` in memory. `session_id` is the file stem.
4. `find_stop.py` takes the stop functions. `builder.py` merges the `tool_results` records in order into one id map (a later result wins, as today), then builds the brief as today.
5. Callers migrate, and `brief/transcript.py` is deleted.
6. `evaluation/score_split.py` treats a session file that the dialect read rejects (`SessionFileError`, for example an empty file) as an `Abstain(no_agent_reply)` row, as the old path-based builder did.

### Slice 6: A Pi or OMP session gives a brief

1. `from_pi.py` reads the entries, indexes them by `id`, and finds the leaf: the last entry of type `message` (any role), `compaction`, or `branch_summary` in file order. It walks `parentId` from the leaf to the root, over every entry type, and reverses the path. Role and content sit under `entry["message"]`.
2. On that path it maps:
   - `message` with role `user` to `human` (text blocks, or a string).
   - role `assistant` to `agent` (`mid` is the entry id; blocks `text` and `toolCall`).
   - role `toolResult` to `tool_results` (`toolCallId`, text blocks joined with `\n`, `isError`).
   - `compaction` and `branch_summary` to `summary` (`SummaryRecord`) with the `summary` text. A summary ends a stretch, as a client line does. The brief shows it as `[summary] <text>` after the final reply, and it never sets `client_error` (engineer decision A, 2026-11-29).
   - It drops role `system` and `custom`, every `custom` and `custom_message` entry, every `priority.*` entry, and every other type (`model_change`, `title`, `model_usage`, and the like).
   - It drops each `toolCall` with `name == "priority_read"` and the `toolResult` with that `toolName` or `toolCallId`. An assistant entry left with no text and no kept call emits no `agent` record, as in `from_claude_code.py`.
3. `host_name` says `omp` when the first line of the file is `type: "title"`, else `pi`.
4. `read_transcript` picks the adapter by `host_transcript_dialect`. `session_id` is the `id` of the `type: "session"` line, and `leaf_id` is the leaf.
5. `cli.py` passes `transcript.session_id` to `load_digest` and `save_digest`, in place of `transcript.stem`.

## Test Plan

No test reaches a live model. All paths are under `priority-dev/`.

Slice 5.

- `tests/transcripts/snapshots/brief-hashes-56.json`: `{ "taken_at": "<commit sha>", "stops": { "<session>:<stop 3 digits>": "<sha256 of for_model() as utf-8>" } }`. The 56 stops are the holdout part of `fixtures/real/manifest-all.json`: 56 stops in 24 sessions. This is the set behind the 0.654 score (`probes/limit64k-report.md`, "56 / 24"; `fixtures/real/runs/limit64k/holdD1.txt`). RED builds the list with `parts_of` from `evaluation/split.py` and `stop_key` from `evaluation/check.py`, and the briefs with the old `build_brief(path, stop=n)` with no `previous` and no shrink model, as `evaluation/runner.py` does. All 56 gave `gate=pass`, so each hash is of a `StopBrief` text.
- `tests/transcripts/snapshots/brief-hashes-committed.json`: the same format for every stop of each file of `fixtures/made-up/*.jsonl` (the files that exist before slice 5) and `fixtures/run-3.jsonl`. These files are committed, so this check runs on every machine.
- `tests/transcripts/test_brief_hashes.py`: one case for each file. The 56 case skips when `fixtures/real/` is absent (03-program-design rule 5), and slice evidence records the run on a machine that has it.
- `test_from_claude_code.py`: a `priority read` call and a `uv run priority read` call, with their results, are absent from the next brief; a Bash call of another command stays; a mixed user record keeps its tool result.
- `test_priority_dev_transcript_writer.py`, `test_host_transcript_dialect.py`: the writer keeps the record order; a file that starts with a `title` line then a `session` line is `pi`; an empty file raises.
- The five `tests/brief/snapshots/brief-*.txt` and `run-3-stop-2.json` stay unchanged.

Slice 6.

- `fixtures/made-up/pi/branched-session.jsonl`: a made-up Pi session with a fork (two children of one entry), a `compaction`, a `branch_summary`, a `custom` entry, and a `priority_read` call with its result. `fixtures/made-up/omp/session.jsonl`: the same shape with a `title` first line, `runtime` keys, and a `custom_message`.
- A redacted copy of a real session of each host, each at most 40 lines: structure and ids kept, every text replaced by made-up text, cwd and paths replaced, no key. The OMP copy follows the first line that the E1 probe record quotes. Both live in the same two folders.
- `test_from_pi.py`: only the active branch reaches the records; the compaction and branch summary are `client` records; the call and result of `priority_read` are absent; a Pi and an OMP file give briefs.
- `tests/brief/test_pi_brief.py`: `uv run priority brief <fixture>` exits 0 and prints a brief; with `--stop 1` it prints the first stop.
- `tests/reading/test_digest_store_session_id.py`: two files with the same stem and different session ids store two digests, and each next brief loads its own.

## Risks & Open Questions

1. **OMP header (conflict with `contracts.md`).** `contracts.md` says a first line with `type: "session"` is `pi`. A real OMP file starts with a `type: "title"` line, and the `session` line is the second line. Pi starts with `session`. A first-line-only rule would call every OMP file `claude-code`. This design skips leading `title` lines. The E1 probe record settles it.
2. **Mixed user record.** See slice 5 step 2. If the adapter loses its tool results, a tool item shows an empty result and the hash check fails.
3. **Test call sites.** About 20 tests call `build_brief(path)`, and `test_build_brief_signature` reads the signature. Each changes to `read_transcript(path)`. The byte check and the snapshots, not those tests, prove the builder did not change.
4. **Leaf of a Pi file.** The file does not record a tree move with no later message. The rule "last message entry" reads the last branch that got an entry. OMP `model_usage` entries have a `parentId` that is not the leaf, so the walk starts from a message entry, not the last line.
5. **Dropped `custom_message`.** OMP puts background-job results in `custom_message` entries that the model sees. This design drops them, like `custom`. A later change can map them to `client`.
6. **Pi error stops.** An assistant entry with `stopReason: "error"` stays an `agent` record in this epic. It is not a client line.
7. **`brief/find_stop.py` is a new file name** that `02-architecture.md` does not list. `03-program-design.md` flags it.
