# Epic E4: Program score

Feature: priority-dev-pi-extension
Epic ID: E4

Grounded in `03-program-design.md` (E4 files, `program_scores.py`, the `score_holds` table), `02-architecture.md` ("Score holds"), and the abort conditions of `goal.json`. Paths are from the repo root.

## Scope and Intent

D1 scored 0.654 on 56 labelled Claude Code stops. That score does not cover Pi or OMP. This epic records the D1 score for each dialect in `priority-dev/program-scores.json`, so that `priority read` can set `score_holds`. It also tests abort gate 3: "On a labelled sample of Pi or OMP stops, D1 scores clearly below the Claude Code baseline of 0.654".

- Slice 8 writes the Claude Code entry and the lookup.
- Slice 9 labels a Pi and OMP sample, scores D1 on it, and writes the `pi` entry and the report.

No host code starts before slice 9 ends. If the report says that gate 3 fires, the design stops there.

## Files Touched

| Path | Slice | Change |
|---|---|---|
| `priority-dev/program-scores.json` (new) | 8, 9 | Slice 8: the `claude-code` entry. Slice 9: the `pi` entry |
| `priority-dev/src/priority/reading/program_scores.py` (new) | 8 | `program_hash`, `score_holds` |
| `priority-dev/src/priority/reading/read_session.py` | 8 | Replaces the slice 7 value `false` with `score_holds(program_hash(program), dialect)` |
| `priority-dev/tests/reading/test_program_scores.py` (new) | 8, 9 | The table of `score_holds` |
| `priority-dev/tests/reading/test_read_session.py` | 8 | Two cases for `score_holds` in the Reading |
| `priority-dev/probes/program_score_report.py` (new) | 9 | Reads one eval output, writes the report and the `pi` entry. Imports `interval` from `probes/digest_report.py` |
| `priority-dev/tests/reading/test_program_score_report.py` (new) | 9 | The report script on made-up eval output |
| `priority-dev/fixtures/pi-set-manifest.json` (new, committed) | 9 | Session ids, host, and stop numbers of the sample. No text |
| `priority-dev/fixtures/real/pi-labels.json` (new, Git-ignored) | 9 | The confirmed labels |
| `priority-dev/fixtures/real/<session id>.jsonl` (Git-ignored) | 9 | The Pi and OMP session copies that the manifest names |
| `priority-dev/reports/pi-score-report.md` (new, committed) | 9 | The score report |

`probes/program_score_report.py` is a name that `03-program-design.md` does not list. It makes the report repeatable.

## Types & Signatures

```python
# reading/program_scores.py   (as 03-program-design.md)
SCORES_PATH: Path
MIN_SESSIONS = 5
def program_hash(program: Path | None) -> str | None: ...        # sha256 of the file bytes
def score_holds(program_hash: str | None, dialect: Dialect, scores_path: Path = SCORES_PATH) -> bool: ...

# probes/program_score_report.py
def pass_rule(score: float, rows: list[dict], baseline: float = 0.654) -> dict: ...
    # rows: [{"session": str, "diff": float}] where diff = stop score - baseline
    # returns {"diff": float, "diff_interval": [lo, hi] | None, "holds": bool, "gate3_fires": bool}

# command line: program_score_report.py EVAL_OUTPUT [--check]
#   without --check: writes reports/pi-score-report.md and the `pi` entry of program-scores.json
#   with --check: writes nothing and prints the numbers that it would write, so a validator can compare
```

`score_holds` rules, as in `03-program-design.md`: no entry or a `None` hash gives `False`; `baseline: true` gives `True`; fewer than 5 sessions or no `diff_interval` gives `False`; else `diff_interval[1] >= 0`.

`pass_rule` uses `digest_report.interval(rows)` (95 percent bootstrap over sessions, fixed seed) and does not write a second interval routine. Under 5 sessions it returns `diff_interval: None`, `holds: False`, and `gate3_fires: False`. With 5 sessions or more, `holds` is `hi >= 0` and `gate3_fires` is `hi < 0`: the interval of the difference lies wholly below zero. That is the reading of "clearly below" in this design.

`program-scores.json` has the shape in `03-program-design.md`. The key is the sha256 of `probes/programs/gepa-armC3s-seeded-budget5-seed7.json`, which is `94e74499ed5c9eb22f86daecbf2578a04f0c10f7ef9eef17f5c3f9c1f64e0bc9` at the time of writing. The `claude-code` entry holds `baseline: true`, `sessions: 24`, `stops: 56`, `score: 0.654`. The example in `03-program-design.md` shows `"sessions": 56`; the run has 56 stops in 24 sessions (`probes/limit64k-report.md`), so this design uses 24.

## Slice Decomposition

### Slice 8: Score holds for Claude Code

1. Write `program_scores.py` and its table test first.
2. Write the `claude-code` entry from the committed record `probes/limit64k-report.md` ("D1 − A", all, 56 / 24, 0.654) and `fixtures/real/runs/limit64k/holdD1.txt` (mean of the 56 `score stop` lines is 0.6536).
3. `read_session.py` calls `score_holds`.

### Slice 9: Pi and OMP score

1. The engineer picks at least 5 Pi or OMP sessions and at least 30 stops. The GREEN agent copies the files to `fixtures/real/<session id>.jsonl`, lists them in `fixtures/pi-set-manifest.json` (same shape as `fixtures/set-manifest.json`), and drafts labels with `tools/draft_fixtures.py`. The engineer confirms each label live. A label has `confirmed_by` and `confirmed_on`, and a `payloads` and `priority` for the scored stops.
2. Check: `uv run priority fixtures check --manifest fixtures/pi-set-manifest.json --labels fixtures/real/pi-labels.json --real-dir fixtures/real`.
3. Score: `uv run priority eval --split all --manifest fixtures/pi-set-manifest.json --labels fixtures/real/pi-labels.json --real-dir fixtures/real --program probes/programs/gepa-armC3s-seeded-budget5-seed7.json --threads 3 --log-dir fixtures/real/runs/pi-score/logs > fixtures/real/runs/pi-score/evalD1.txt`. The eval brief is the brief behind the 0.654 score: no digest, no shrink.
4. `probes/program_score_report.py fixtures/real/runs/pi-score/evalD1.txt` writes `reports/pi-score-report.md` and the `pi` entry.
5. The report states one of three results: the score holds; no interval (under 5 sessions); or abort gate 3 fires, with the goal.json wording. The report also quotes the session and stop counts, the score, the difference, the interval, and the interval width.

## Test Plan

No test reaches a live model. Slice 9's eval run is live and is an evidence step, not a test.

- `test_program_scores.py` (the table of `03-program-design.md`): D1 and `claude-code` gives `True`; D1 and `pi` before slice 9 gives `False`; another hash gives `False`; `None` hash gives `False`; 4 sessions with an interval gives `False`; 5 sessions with `[-0.12, 0.03]` gives `True`; 5 sessions with `[-0.2, -0.01]` gives `False`; a missing dialect gives `False`; a missing file gives `False`. The cases use a `tmp_path` copy of the scores file.
- `test_read_session.py`: a Claude Code fixture with D1 gives `score_holds: true`; a Pi fixture gives `false`; another program file gives `false`.
- `test_program_score_report.py`: made-up eval lines for 6 sessions give an interval and `holds`; for 4 sessions give `diff_interval: None`; for a clearly low set give `gate3_fires: true`.
- Slice 9 evidence: the committed `reports/pi-score-report.md` and `fixtures/pi-set-manifest.json`. The labels and the eval output are Git-ignored and stay on the machine; the validator reads them there.

## Risks & Open Questions

1. **Sample size.** 5 sessions give an interval that may be too wide to reach a verdict, so `pi` would stay `False`. The report prints the interval width. The engineer decides whether to label more (`03-program-design.md`, decision 6).
2. **OMP and Pi in one entry.** `program-scores.json` has one `pi` dialect entry for both hosts. The sample should hold both. The report counts sessions of each host (`host_name`). If OMP has fewer than 5 sessions alone, it shares the entry.
3. **Slice 7 value.** Slice 7 prints `score_holds: false` because no `program-scores.json` exists. Slice 8 replaces that with the lookup.
4. **"Clearly below"** is not defined in `goal.json`. This design uses: interval from 5 sessions or more, and its upper end below zero. The engineer can overrule it at slice 9.
5. **Judge cost.** The eval run calls a live judge model for each stop. Run it once, and keep the output file.
6. **Labels are private.** `fixtures/real/` is Git-ignored. `fixtures check` fails if a real file is not ignored.
