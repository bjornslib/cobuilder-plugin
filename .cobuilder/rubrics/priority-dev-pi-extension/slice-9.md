# Rubric: Slice 9 — Pi and OMP score

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E4
Slice goal: A labelled sample of Pi and OMP stops from at least 5 sessions exists. A score report gives D1's score and the interval of its difference from 0.654. `program-scores.json` gets the `pi` entry, and `priority read` on a Pi file prints the matching `score_holds`. When the score is clearly below 0.654, the report says that abort gate 3 fires
Test command: `uv run --project priority-dev pytest priority-dev/tests -q`

This slice has a live part: the engineer confirms each label, and a live judge model scores the stops. The validator reads the files that the live run left. `priority-dev/fixtures/real/` is Git-ignored, so the labels and the eval output stay on the machine, and the validator reads them there. Abort gate 3 reads, in `docs/architecture/designs/priority-dev-pi-extension/goal.json`: "On a labelled sample of Pi or OMP stops, D1 scores clearly below the Claude Code baseline of 0.654".

## Criteria

### C1 — A labelled sample of at least 5 sessions exists [CRITICAL]
**Must be true:** `priority-dev/fixtures/pi-set-manifest.json` (committed) lists at least 5 sessions and at least 30 stops of Pi or OMP files, and says which host each session is. `priority-dev/fixtures/real/pi-labels.json` holds a confirmed label for every listed stop: each has `confirmed_by` and `confirmed_on`, and each scored stop has `payloads` and `priority`. The engineer confirmed the labels; a draft with no confirmation does not count.
**Evidence to check:** `python3 -c "import json;m=json.load(open('priority-dev/fixtures/pi-set-manifest.json'));print(len(m),sum(len(e['stops']) for e in m))"`; `cd priority-dev && uv run priority fixtures check --manifest fixtures/pi-set-manifest.json --labels fixtures/real/pi-labels.json --real-dir fixtures/real` exits 0; `grep -c confirmed_by priority-dev/fixtures/real/pi-labels.json`; check that no label has an empty `confirmed_by`.
**Scoring:** 1.0 — 5 sessions or more, 30 stops or more, and `fixtures check` passes. 0.5 — 5 sessions but under 30 stops, or the check passes with a warning. 0.0 — under 5 sessions, or a label with no confirmation stamp.

### C2 — The score report gives the score and the interval [CRITICAL]
**Must be true:** `priority-dev/reports/pi-score-report.md` (committed) states the program (D1 and its sha256), the session and stop counts for each host, the D1 score on the sample, the baseline 0.654, the difference, and the 95 percent interval of the difference. The interval is the one that `probes/digest_report.py` computes (`interval`, bootstrap over sessions, fixed seed). With under 5 sessions the report says that there is no interval. The numbers match the eval output of the run.
**Evidence to check:** read the report; read the local eval output `priority-dev/fixtures/real/runs/pi-score/evalD1.txt` (it holds one `score stop` line for each stop and the line `overall including ambiguous`); recompute: `cd priority-dev && uv run python probes/program_score_report.py fixtures/real/runs/pi-score/evalD1.txt --check` prints numbers equal to the report. The eval command must be named in the report: `uv run priority eval --split all --manifest fixtures/pi-set-manifest.json --labels fixtures/real/pi-labels.json --real-dir fixtures/real --program probes/programs/gepa-armC3s-seeded-budget5-seed7.json`.
**Scoring:** 1.0 — all fields present and the recompute matches. 0.5 — the numbers match but a field (interval width, host counts) is missing. 0.0 — a number does not match the eval output, or the eval output does not exist.

### C3 — `program-scores.json` has the `pi` entry and the pass rule [CRITICAL]
**Must be true:** under the D1 hash, a `pi` entry has `baseline: false`, `sessions`, `stops`, `score`, and `diff_interval` (`[lo, hi]`, or null with under 5 sessions). The numbers equal those of the report. `priority read` on a Pi file with D1 prints `score_holds: true` when `hi >= 0` and 5 sessions or more, and `false` otherwise. The `claude-code` entry of slice 8 is unchanged.
**Evidence to check:** `python3 -c "import json;print(json.load(open('priority-dev/program-scores.json')))"`; `uv run --project priority-dev pytest priority-dev/tests/reading/test_program_scores.py priority-dev/tests/reading/test_read_session.py -q` (a Pi case reads the committed file, with a stub model); compare the entry and the report.
**Scoring:** 1.0 — entry equals report, the Pi `score_holds` matches the rule, and the `claude-code` entry is unchanged. 0.5 — the entry equals the report but `priority read` on a Pi file is not tested. 0.0 — the entry differs from the report, or `score_holds` disagrees with the rule.

### C4 — The report states the gate 3 verdict
**Must be true:** the report has one verdict line. It says "abort gate 3 fires" when the sample has 5 sessions or more and the upper end of the interval is below zero (clearly below 0.654). It says the score holds when that end is zero or above. It says that no interval exists, and the gate is undecided, when there are under 5 sessions. The line names the wording of the gate from `goal.json`.
**Evidence to check:** read the verdict line against the interval in the report; `uv run --project priority-dev pytest priority-dev/tests/reading/test_program_score_report.py -q` has a case for each of the three verdicts, on made-up eval lines.
**Scoring:** 1.0 — the verdict agrees with the interval and all three are tested. 0.5 — the verdict agrees but only one case is tested. 0.0 — the verdict contradicts the interval, or gate 3 is not mentioned.

### C5 — No live call in the tests, and the live run is recorded
**Must be true:** the tests make no live model call. The live eval run is recorded in the report: its date, the command, and the judge model. Labels and session copies stay Git-ignored; no file of `fixtures/real/` is staged.
**Evidence to check:** `uv run --project priority-dev pytest priority-dev/tests -q`; `git status --short priority-dev/fixtures/real` prints nothing for tracked files; `git check-ignore -v priority-dev/fixtures/real/pi-labels.json` prints the rule.
**Scoring:** 1.0 — true. 0.5 — the run is not recorded. 0.0 — a test calls a live model, or a real session is staged.

## Regression check
`uv run --project priority-dev pytest priority-dev/tests -q` passes, including the byte check of slice 5 and the `score_holds` table of slice 8. The `claude-code` entry still reads 0.654.

## Out of scope
- The Claude Code entry, `program_scores.py`, and the first `score_holds` lookup (slice 8).
- Any host code: the core, the Pi package, the question hook (slices 10 to 16).
- A new D1 program or an optimiser run. The sample scores the saved D1 as it is.
- Labelling more sessions after the report. The engineer decides that when the interval is too wide.
