# Rubric: Slice 8 — Score holds for Claude Code

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E4
Slice goal: `program-scores.json` holds the 56-stop Claude Code score of D1. `priority read` on a Claude Code file prints `score_holds: true`, on a Pi file `false`, and with another program `false`
Test command: `uv run --project priority-dev pytest priority-dev/tests -q`

D1 is `priority-dev/probes/programs/gepa-armC3s-seeded-budget5-seed7.json`. The score is the D1 run on the holdout part of `fixtures/real/manifest-all.json`: 56 stops in 24 sessions, 0.654 (`priority-dev/probes/limit64k-report.md`).

## Criteria

### C1 — `program-scores.json` holds the D1 score for Claude Code [CRITICAL]
**Must be true:** `priority-dev/program-scores.json` is valid JSON with `version`, `baseline` 0.654, and, under the sha256 of the D1 file, a `claude-code` entry with `baseline: true`, `sessions: 24`, `stops: 56`, and `score` 0.654. The hash is the sha256 of the D1 file bytes. The numbers match the committed record `limit64k-report.md`.
**Evidence to check:** `sha256sum priority-dev/probes/programs/gepa-armC3s-seeded-budget5-seed7.json` equals the key; `python3 -c "import json;print(json.load(open('priority-dev/program-scores.json')))"`; read the row "D1 − A, all, 56 / 24, 0.654" of `priority-dev/probes/limit64k-report.md`. When `priority-dev/fixtures/real/runs/limit64k/holdD1.txt` exists, its line `overall including ambiguous: 0.654 (56 stops)` matches.
**Scoring:** 1.0 — key, counts, and score all match. 0.5 — the score is right but the sessions count or the key is wrong. 0.0 — no file, or a made-up number.

### C2 — `priority read` sets `score_holds` from the file [CRITICAL]
**Must be true:** with D1 as `--program`, a Claude Code file gives `score_holds: true`; a Pi file gives `false` (no `pi` entry yet); another program file gives `false`; no `--program` gives `false`. The value comes from `reading/program_scores.py`, and the fixed `false` of slice 7 is gone.
**Evidence to check:** `uv run --project priority-dev pytest priority-dev/tests/reading/test_read_session.py -q` (stub model); read the cases; `grep -n "score_holds" priority-dev/src/priority/reading/read_session.py` shows a call of `score_holds(program_hash(...), dialect)`.
**Scoring:** 1.0 — all four cases tested and the constant is gone. 0.5 — three cases. 0.0 — `score_holds` is still constant.

### C3 — The `score_holds` table is tested [CRITICAL]
**Must be true:** `test_program_scores.py` covers: D1 and `claude-code` is `True`; D1 and `pi` with no entry is `False`; another hash is `False`; a `None` hash is `False`; 4 sessions with an interval is `False`; 5 sessions with interval `[-0.12, 0.03]` is `True`; 5 sessions with `[-0.2, -0.01]` is `False`; a missing dialect is `False`; a missing file is `False`. The pass rule is the interval of the difference from 0.654 reaching zero or above, and under 5 sessions there is no interval and the result is `False`.
**Evidence to check:** `uv run --project priority-dev pytest priority-dev/tests/reading/test_program_scores.py -q -v` lists the cases; read the module for `MIN_SESSIONS = 5` and `diff_interval[1] >= 0`.
**Scoring:** 1.0 — all nine cases. 0.5 — seven or eight. 0.0 — fewer, or the rule differs.

### C4 — No live call and no change to the other commands
**Must be true:** no test reaches a live model. `priority interpret`, `priority digest`, and `priority brief` give the same output as before.
**Evidence to check:** `uv run --project priority-dev pytest priority-dev/tests -q`; `git diff --stat` touches no file of `brief/` or `interpreter/`.
**Scoring:** 1.0 — true. 0.0 — a live call, or another command changed.

## Regression check
`uv run --project priority-dev pytest priority-dev/tests -q` passes, including the byte check of slice 5.

## Out of scope
- The `pi` entry and any score on Pi or OMP stops (slice 9).
- The labelled Pi sample and the score report (slice 9).
- Showing `score unproven` in a pane, and the use of `score_holds` by `evaluate` (slices 10 and 18).
