# Rubric: Slice 2 — Python files named by their result

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E0
Slice goal: Every file of `priority-dev/src/priority` and `priority-dev/tests` sits at its path in the layout of `02-architecture.md`. `uv run --project priority-dev pytest priority-dev/tests -q` passes with the same test count as before. The saved D1 program loads, and `priority interpret` prints the same reading for a stored transcript. The structure record shows no twin-name finding under `priority-dev/src`
Test command: `uv run --project priority-dev pytest priority-dev/tests -q`

The base for every "before" number is the commit before this slice. Make a copy with `git worktree add /tmp/e0s2-base <slice-base-sha>` (the sha of HEAD before the slice; slice 1 is already in it). Remove the copy after.

## Criteria

### C1 — Every source file sits at its path in the layout, and no old path remains [CRITICAL]
**Must be true:** each "Now" path of the "Python source map" in `03-program-design.md` (which follows the layout of `02-architecture.md`) exists, and each "Was" path is gone. The modules `brief/transcript.py` and `brief/builder.py` stay where they are. No import, string, or doc names an old module.
**Evidence to check:**
- For each pair of the map: `test -f priority-dev/src/priority/<now>` and `! test -e priority-dev/src/priority/<was>`. Script the loop.
- `grep -rnE "priority\.(config|run_folder|digest_store|optimise|optimise_report|gepa_log|gepa_proposer|proposer_reference|structure_diff|trainset|valset|valset_mix)\b|brief\.(models|shrink|questions)\b|interpreter\.(signatures|module|shrink|models|calls)\b|evaluation\.(runner|judge|judge_check|judge_check_store|judge_probe)\b|replay\.runner\b" priority-dev --include=*.py --include=*.md --include=*.toml --include=*.json -l` finds no file outside `priority-dev/.venv`, `priority-dev/reports/logs`, and `priority-dev/probes/*-report.md` history files. Name any hit.
- `git diff --stat -M <slice-base-sha> -- priority-dev/src` shows renames.
- `find priority-dev/src -name __pycache__ -prune -o -name '*.py' -print | wc -l` is the base count plus the three new `__init__.py` files.
**Scoring:**
- 1.0 — every pair holds, and the grep gives no live hit.
- 0.5 — every pair holds, but one doc or probe file still names an old module.
- 0.0 — a file is missing, an old path remains, or an import is broken.

### C2 — The tests sit in one folder per source folder, with the same test count [CRITICAL]
**Must be true:** the test folders are `tests/{brief,interpreter,reading,cli,evaluation,evaluation/judge,optimiser,replay,install,support}`, as `03-program-design.md` maps them. `*_support.py` files are in `tests/support`, and `pyproject.toml` has `pythonpath = ["src", "tests/support"]`. No folder holds more than 20 test files. The number of collected tests equals the number before the slice, plus the install tests that slice 1 already counted.
**Evidence to check:**
- Now: run `uv run --project priority-dev pytest priority-dev/tests -q --co -q` and add up the per-file counts; the last line is one file's count, not the total. Before: the same command in `/tmp/e0s2-base`. The two numbers are equal. Name both.
- `uv run --project priority-dev pytest priority-dev/tests -q` passes, with no skipped or deselected test that the base ran.
- `for d in $(find priority-dev/tests -type d -not -name __pycache__ -not -name snapshots); do echo $d $(ls $d/test_*.py 2>/dev/null | wc -l); done` has no count over 20. The total of `test_*.py` is 63 plus the install test of slice 1.
- `grep -n pythonpath priority-dev/pyproject.toml`.
- `git diff -M --stat <slice-base-sha> -- priority-dev/tests` shows renames. A moved test file changed only in its imports and the paths of its fixtures.
**Scoring:**
- 1.0 — same count, the suite passes, every folder is in the map, and no folder is over 20.
- 0.5 — same count and pass, but one test sits in a different folder than the map, or one folder is over 20.
- 0.0 — the count differs, a test fails, or a support module is not found.

### C3 — The saved D1 program still loads [CRITICAL]
**Must be true:** the interpreter program saved as D1 (`priority-dev/probes/programs/gepa-armC3s-seeded-budget5-seed7.json`) loads into the renamed `Interpreter` module, and the loaded instruction equals the one that loads at the base.
**Evidence to check:**
- From `priority-dev`: `uv run python -c "from priority.interpreter.interpret_stop import Interpreter; p = Interpreter(lm=None); p.load('probes/programs/gepa-armC3s-seeded-budget5-seed7.json'); print(sorted(n for n, _ in p.named_predictors())); print(len(p.dump_state()['propose']['signature']['instructions']) if 'propose' in p.dump_state() else p.dump_state().keys())"`. If the state keys differ, print `json.dumps(p.dump_state(), sort_keys=True)` and hash it with `sha256sum`.
- Run the same load in `/tmp/e0s2-base/priority-dev` with the old import (`priority.interpreter.module`). The two outputs, or hashes, are equal.
- `uv run --project priority-dev pytest priority-dev/tests/interpreter/test_interpret_program.py -q` passes.
**Scoring:**
- 1.0 — the program loads, the printed state equals the base, and the program test passes.
- 0.5 — it loads, but the state was compared only through the test.
- 0.0 — the load raises, or the state differs.

### C4 — `priority interpret` prints the same reading for a stored transcript
**Must be true:** for a stored transcript and a fixed stub model, `priority interpret` prints the same JSON after the slice as before it. The same holds for `priority brief` on that transcript.
**Evidence to check:**
- Write a throwaway script under `/tmp` that follows `run_cli` in `priority-dev/tests/cli/test_interpret_cli.py`: monkeypatch `interpreter_lm` with the `dummy([propose([step("reply"), step("pick_option")], priority="P1")])` model of `interpret_support`, run `cli.main(["interpret", "fixtures/made-up/waiting-question.jsonl"])`, and print stdout.
- Run it in the worktree and in `/tmp/e0s2-base` (use each tree's module names). `diff` of the two outputs is empty.
- `uv run priority brief priority-dev/fixtures/made-up/waiting-question.jsonl` in both trees. `diff` is empty.
- `uv run --project priority-dev pytest priority-dev/tests/cli/test_interpret_cli.py priority-dev/tests/brief -q` passes.
**Scoring:**
- 1.0 — both diffs are empty and the tests pass.
- 0.5 — the `brief` diff is empty and the CLI test passes, but the stub run for `interpret` was not shown.
- 0.0 — any output differs, or the command fails.

### C5 — No twin-name finding under `priority-dev/src`
**Must be true:** the whole-repository structure record shows no `twin-name` finding whose path or members sit under `priority-dev/src`. The names `config`, `models`, `runner`, `report`, and `shrink` appear at most once as a file stem under `priority-dev/src/priority`, or not at all.
**Evidence to check:**
- `uv run shared/structure_evidence.py --repo --out /tmp/x.json`, then `jq '[.findings[] | select(.signal == "twin-name") | tostring | select(contains("priority-dev/src"))] | length' /tmp/x.json`. It prints `0`. If `.findings` has another shape, inspect the file with `jq 'keys'` first and use the key that holds the findings.
- `find priority-dev/src -name '*.py' | xargs -n1 basename | sort | uniq -d`. It names no stem in the twin list. `__init__.py` is allowed.
- `uv run shared/structure_evidence.py --repo --compare <record at base> --out /tmp/y.json` is optional: no `worse` trend on `priority-dev/src`.
**Scoring:**
- 1.0 — the count is 0 and no duplicate stem of the list remains.
- 0.5 — the count is 0, but the record was run on a copy, or a duplicate non-twin stem remains.
- 0.0 — one or more twin-name findings under `priority-dev/src`.

## Regression check
- Slice 1 results stay true: `uv run pytest tests -q` passes, and `claude plugin test priority-dev/hosts/claude-code` passes.
- `priority-dev/hosts/` and `.claude-plugin/` are unchanged in this slice.
- No source file gains or loses behaviour: the diff of each moved module, with imports and docstring paths set aside, is empty (`git diff -M --color-moved` shows only moved blocks).
- No new file over about 200 lines.

## Out of scope — do not penalise
- The `transcripts/` folder, `brief/find_stop.py`, and the move of `brief/transcript.py` (slices 5 and 6).
- The `read` command and `reading/read_session.py` (slice 7). `reading/` holds only `digest_store.py` now.
- `program_scores.py` and `program-scores.json` (slices 8 and 9).
- The `tests/transcripts/` folder and its byte-hash test (slice 5).
- A folder over the cohesion mark in the structure record, other than `twin-name`.
- The probe, the core, and the hosts (slices 3, 4, 10 to 16).
