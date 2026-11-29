# Rubric: Slice 6 — A Pi or OMP session gives a brief

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E2
Slice goal: `uv run priority brief <file>` on a Pi or OMP session prints a stop brief of the active branch only. Summaries become client lines, the `priority_read` trace is gone, and digests key on the session id.
Test command: `uv run --project priority-dev pytest priority-dev/tests -q`

Rewritten 2026-11-29 before VALIDATE: GREEN of slice 3 saw excerpts of the first version. Find the slice-6 tests and fixtures from the slice diff (`git diff <sliceBase>..HEAD --name-only`), not from names in this file.

## Criteria

### C1 — Only the active branch reaches the brief [CRITICAL]
**Must be true:** in a forked Pi session, the brief follows `parentId` from the leaf (the last `message`, `compaction`, or `branch_summary` entry in file order) back to the root. Text that only the abandoned fork holds never appears. System and custom messages, `custom` and `custom_message` entries, `priority.*` entries, and bookkeeping types (`model_change`, `title`, `model_usage`) never appear. An assistant `toolCall` shows as a tool item with its `toolResult` text and error flag.
**Evidence to check:** find the forked fixture in the diff. Run `uv run --project priority-dev priority brief <it>`. Pick one marker string unique to each fork from the fixture, and grep the output: the dead-fork marker is absent, the live-fork marker is present. Run the slice's adapter and brief tests.
**Scoring:** 1.0 — live fork only, every dropped kind tested absent, tool item with result shown. 0.5 — fork right, one dropped kind untested or leaking. 0.0 — dead-fork text in the brief, or the walk ignores `parentId`.

### C2 — Summaries are client lines [CRITICAL]
**Must be true:** a `compaction` and a `branch_summary` on the active path each become a `client` record that carries the `summary` text. The brief treats them as it treats a Claude Code client line today (stop finding and the after-stop rules).
**Evidence to check:** a test that reads the adapter's records and asserts `client` with the summary text for both types; the printed brief of a fixture with a summary.
**Scoring:** 1.0 — both types tested and shown. 0.5 — one type. 0.0 — neither.

### C3 — The `priority_read` trace is dropped [CRITICAL]
**Must be true:** an assistant `toolCall` named `priority_read`, and the `toolResult` that answers it, never reach the brief. Another tool's call and result stay. A brief of a session that holds the trace is byte-equal to the brief of the same session with the two entries removed.
**Evidence to check:** a test asserting the absence and the kept neighbour; a test asserting the byte equality.
**Scoring:** 1.0 — absence and equality tested. 0.5 — absence only. 0.0 — call or result in the brief.

### C4 — Digests key on the session id
**Must be true:** `cli.py` passes `transcript.session_id` to `load_digest` and `save_digest`. For a Pi or OMP file the id is the `session` line's `id`; for Claude Code it is the file stem. Two Pi files that share a stem but differ in header id keep separate digests.
**Evidence to check:** `rg -n "stem" priority-dev/src/priority/cli.py` shows no digest key on a stem; a test with two equal-stem files and two ids.
**Scoring:** 1.0 — id-keyed and the equal-stem case tested. 0.5 — id-keyed, equal-stem case untested. 0.0 — still keyed on the stem.

### C5 — Both hosts read, fixtures are safe
**Must be true:** a file whose first line is `type: "title"` and second is `type: "session"` gives dialect `pi` and host name `omp`; a Pi file gives `pi` for both. Each gives a brief through `read_transcript`. Committed slice-6 fixtures hold no key, no home path, and no real conversation text.
**Evidence to check:** dialect and host-name tests; `priority brief` on one OMP and one Pi fixture; `rg -n "sk-|ghp_|AKIA|/Users/|/home/" <slice-6 fixture paths>` prints nothing.
**Scoring:** 1.0 — both hosts tested and briefed, grep clean. 0.5 — one host. 0.0 — a fixture leaks a key or path, or OMP reads as `claude-code`.

## Regression check
The full suite passes. The slice-5 hash tests still pass, so the 56 scored briefs and committed Claude Code briefs stay byte-identical.

## Out of scope
- `priority read`, Reading fields, the one-parse flow (slice 7).
- `score_holds`, `program-scores.json` (slices 8, 9).
- Labelling Pi stops and scoring D1 on them (slice 9).
- The `priority_read` tool itself (slice 14).
- A client line for an assistant entry with `stopReason: "error"`.
