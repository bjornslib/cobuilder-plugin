"""Helpers for the slice 9 tests, the Pi and OMP score (E4). No test here makes a model call.

The contract that these helpers serve (`epic-E4-design.md`, slice 9; `03-program-design.md`, `program-scores.json`):

`priority-dev/probes/program_score_report.py` is a script, so the tests load it by path.

- `pass_rule(score, rows, baseline=0.654) -> dict`. `rows` is `[{"session": str, "diff": float}]`. The result holds
  `diff` (score minus baseline), `diff_interval` (`[lo, hi]` from `digest_report.interval(rows)`, or None under
  `MIN_SESSIONS` sessions), `holds`, and `gate3_fires`.
- `main(argv) -> int`: `EVAL_OUTPUT [--check] [--manifest FILE] [--scores FILE] [--report FILE] [--program FILE]`.
  The epic names only `EVAL_OUTPUT` and `--check`; the four path options are ASSUMED here so that a test can point the
  script at a `tmp_path`. Each defaults to the committed path (`fixtures/pi-set-manifest.json`,
  `program-scores.json`, `reports/pi-score-report.md`, and the saved D1 program).
  - It reads the `score stop` lines of the eval output. A line marked `model_error` or `judge_error` stays out, as it
    stays out of every mean of the eval report. The score is the mean of `overall`. The host of each session comes
    from the manifest entry (`"host": "pi" | "omp"`, ASSUMED: the epic says the manifest holds the host).
  - Without `--check` it writes the report and the `pi` entry of the program whose key is the sha256 of `--program`.
    The `pi` entry holds `baseline: false`, `sessions`, `stops`, `score`, `diff`, and `diff_interval` (null under 5
    sessions). It changes nothing else in the scores file.
  - With `--check` it writes nothing and prints one JSON object with `sessions`, `stops`, `score`, `diff`,
    `diff_interval`, `holds`, and `gate3_fires` (ASSUMED shape).
  - A bad input (no `score stop` line, a session that the manifest lacks) gives a non-zero exit and no write.
- The report is a markdown file. Its fact lines read `- <key>: <value>` (ASSUMED format, as the replay report has):
  `result`, `sessions`, `stops`, `pi sessions`, `omp sessions`, `score`, `baseline`, `difference`, `interval`,
  `interval width`. `result` is `holds`, `no interval`, or `abort gate 3 fires`. `interval` is `[lo, hi]` or
  `none`; `interval width` is a number or `n/a`. The abort-gate-3 result quotes the wording of `goal.json`.
"""
from __future__ import annotations

import dataclasses
import hashlib
import importlib.util
import json
import re
import sys
from pathlib import Path

from probe_support import PRIORITY_DEV

if str(PRIORITY_DEV / "src") not in sys.path:
    sys.path.insert(0, str(PRIORITY_DEV / "src"))

REPO = PRIORITY_DEV.parent
PROBES = PRIORITY_DEV / "probes"
SCRIPT = PROBES / "program_score_report.py"
GOAL = REPO / "docs" / "architecture" / "designs" / "priority-dev-pi-extension" / "goal.json"
COMMITTED_MANIFEST = PRIORITY_DEV / "fixtures" / "pi-set-manifest.json"
COMMITTED_SCORES = PRIORITY_DEV / "program-scores.json"
COMMITTED_REPORT = PRIORITY_DEV / "reports" / "pi-score-report.md"
D1_FILE = PROBES / "programs" / "gepa-armC3s-seeded-budget5-seed7.json"
D1_HASH = "94e74499ed5c9eb22f86daecbf2578a04f0c10f7ef9eef17f5c3f9c1f64e0bc9"
BASELINE = 0.654
CLAUDE_ENTRY = {"baseline": True, "sessions": 24, "stops": 56, "score": 0.654}
STALE_PI_ENTRY = {"baseline": False, "sessions": 1, "stops": 1, "score": 0.1}
RESULTS = ("holds", "no interval", "abort gate 3 fires")
TOLERANCE = 0.0006  # the report and the entry round to three decimals

# Made-up scores of each session. The first set has an interval that spans zero (-0.056 to 0.054); the second set lies
# wholly below the baseline of 0.654.
HOLDING = {"pi-made-up-1": [0.80, 0.70], "pi-made-up-2": [0.50, 0.60], "pi-made-up-3": [0.72, 0.68],
           "omp-made-up-1": [0.58, 0.62], "omp-made-up-2": [0.75, 0.65], "omp-made-up-3": [0.55, 0.69]}
LOW = {"pi-made-up-1": [0.30, 0.35, 0.32], "pi-made-up-2": [0.28, 0.31, 0.33], "pi-made-up-3": [0.40, 0.36, 0.38],
       "omp-made-up-1": [0.25, 0.30, 0.35], "omp-made-up-2": [0.33, 0.37, 0.29], "omp-made-up-3": [0.31, 0.34, 0.36]}
FEW = {"pi-made-up-1": [0.30, 0.35], "pi-made-up-2": [0.28, 0.31], "omp-made-up-1": [0.25, 0.30],
       "omp-made-up-2": [0.33, 0.37]}


def load_script():
    """The report script as a module, loaded by path with its folder on sys.path, as `python probes/...` runs it."""
    assert SCRIPT.is_file(), f"the script {SCRIPT} does not exist yet"
    if str(PROBES) not in sys.path:
        sys.path.insert(0, str(PROBES))
    spec = importlib.util.spec_from_file_location("program_score_report", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def digest_report():
    if str(PROBES) not in sys.path:
        sys.path.insert(0, str(PROBES))
    spec = importlib.util.spec_from_file_location("digest_report", PROBES / "digest_report.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def diff_rows(per_session: dict[str, list[float]]) -> list[dict]:
    """The rows of `pass_rule`: one per stop, with the difference from the baseline."""
    return [{"session": session, "diff": value - BASELINE} for session, values in per_session.items()
            for value in values]


def mean_score(per_session: dict[str, list[float]]) -> float:
    values = [value for scores in per_session.values() for value in scores]
    return sum(values) / len(values)


def eval_text(per_session: dict[str, list[float]], marked: dict[str, list[tuple[int, str]]] | None = None) -> str:
    """Made-up eval output. It holds noise lines that the report must not count, as the real output does.

    `marked` adds, for a session, stops with an error marker (`model_error` or `judge_error`) and an overall of 0.
    """
    lines = ["eval all", f"sessions: {len(per_session)}"]
    stops = []
    for session, values in per_session.items():
        mean = sum(values) / len(values)
        lines.append(f"session {session} overall {mean:.3f} ({len(values)} stops) facts 1.000 steps 1.000")
        stops += [(session, number, f"{value:.3f}", "") for number, value in enumerate(values, 1)]
        for number, marker in (marked or {}).get(session, []):
            stops.append((session, number, "0.000", f" {marker}"))
    for session, number, overall, marker in stops:
        lines.append(f"score stop session={session} stop={number} overall={overall} payload={overall} "
                     f"gate=pass ambiguous=no{marker}")
    lines += [f"stop {session} {number}: {overall}" for session, number, overall, _ in stops]
    lines += ["fact status: 1.000 (12/12)", "steps: 1.000", "judge errors: 0", "model errors: 0",
              f"overall including ambiguous: {mean_score(per_session):.3f} ({len(stops)} stops)",
              f"overall excluding ambiguous: {mean_score(per_session):.3f} ({len(stops)} stops)"]
    return "\n".join(lines) + "\n"


def manifest_for(sessions) -> list[dict]:
    """A manifest of the shape of `set-manifest.json`, with one more key for each session: `host`."""
    return [{"session": session, "host": "omp" if session.startswith("omp") else "pi", "stops_in_session": 9,
             "stops": [1, 3, 5, 7, 9], "skipped": []} for session in sessions]


@dataclasses.dataclass
class Rig:
    """A made-up manifest, program file, and scores file in a tmp_path, and the paths of the outputs."""

    root: Path
    manifest: Path
    program: Path
    scores: Path
    report: Path
    key: str

    def args(self, eval_output: Path, *extra: str) -> list[str]:
        return [str(eval_output), "--manifest", str(self.manifest), "--scores", str(self.scores),
                "--report", str(self.report), "--program", str(self.program), *extra]

    def scores_data(self) -> dict:
        return json.loads(self.scores.read_text(encoding="utf-8"))

    def pi_entry(self) -> dict:
        return self.scores_data()["programs"][self.key]["dialects"]["pi"]


OTHER_KEY = "e" * 64
OTHER_PROGRAM_ENTRY = {"name": "other", "dialects": {"pi": {"baseline": False, "sessions": 9, "stops": 99,
                                                              "score": 0.5, "diff_interval": [-0.3, -0.1]}}}


def make_rig(tmp_path: Path, sessions) -> Rig:
    manifest = tmp_path / "pi-set-manifest.json"
    manifest.write_text(json.dumps(manifest_for(sessions)), encoding="utf-8")
    program = tmp_path / "saved-program.json"
    program.write_bytes(b'{"made": "up program bytes"}')
    key = hashlib.sha256(program.read_bytes()).hexdigest()
    scores = tmp_path / "program-scores.json"
    scores.write_text(json.dumps({
        "version": 1, "baseline": BASELINE,
        "programs": {key: {"name": "D1", "dialects": {"claude-code": CLAUDE_ENTRY, "pi": STALE_PI_ENTRY}},
                     OTHER_KEY: OTHER_PROGRAM_ENTRY}}), encoding="utf-8")
    (tmp_path / "reports").mkdir()
    return Rig(tmp_path, manifest, program, scores, tmp_path / "reports" / "pi-score-report.md", key)


def write_eval(rig: Rig, per_session: dict[str, list[float]], marked=None) -> Path:
    path = rig.root / "evalD1.txt"
    path.write_text(eval_text(per_session, marked), encoding="utf-8")
    return path


def run_main(module, argv: list[str]) -> int:
    """The exit code of `main(argv)`, whether it returns or raises SystemExit."""
    try:
        code = module.main(argv)
    except SystemExit as exc:
        code = exc.code
    return 0 if code in (None, 0) else (code if isinstance(code, int) else 1)


FACT = re.compile(r"^- ([a-z0-9 ]+): (.*)$", re.MULTILINE)
PAIR = re.compile(r"\[\s*([-+]?\d*\.?\d+)\s*,\s*([-+]?\d*\.?\d+)\s*\]")


def facts(report: str) -> dict[str, str]:
    """The `- key: value` lines of a report."""
    return {key: value.strip() for key, value in FACT.findall(report)}


def number(text: str) -> float:
    found = re.search(r"[-+]?\d*\.?\d+", text)
    assert found, f"no number in {text!r}"
    return float(found.group(0))


def interval_of(text: str) -> list[float] | None:
    if text == "none":
        return None
    found = PAIR.search(text)
    assert found, f"no interval in {text!r}"
    return [float(found.group(1)), float(found.group(2))]


def gate3_wording() -> str:
    """The abort condition of goal.json that gate 3 names. The test resolves it from the file."""
    found = [item for item in json.loads(GOAL.read_text(encoding="utf-8"))["abort_if"]
             if "Claude Code baseline of 0.654" in item]
    assert len(found) == 1, f"goal.json holds {len(found)} gate 3 conditions"
    return found[0]
