"""The score output is the same with and without marks (slice 7 of review-findings-feedback).

`compute_scores.py` reads one fixed payload and never reads the record, the marks file, a
judgment, or a mark. The first case runs it before and after a gate writes marks into a
record; the two outputs are equal. The second case reads the score scripts and checks that
none of them names a review-findings name. The second case passes today: it pins the
existing behaviour, and the first case fails until the gate command exists.

Run with: uv run pytest tests/test_review_findings_score.py -q
"""
from __future__ import annotations

import json
import subprocess
import sys

from _review_findings_gate_support import entry, joined, keys_of_type, marks_file, run_gate, sha_of
from _review_findings_support import REPO_ROOT, load_record

SCRIPTS = REPO_ROOT / "plugins" / "architect" / "scripts"
COMPUTE_SCORES = SCRIPTS / "compute_scores.py"
NAMED = ("review-findings.json", "review-marks", "review_findings", "judgment", "mark")
PAYLOAD = {
    "Security": {"P0": 2, "P1": 3, "P2": 1},
    "Architecture": {"P0": 0, "P1": 2, "P2": 1},
    "Code Quality": {"P0": 0, "P1": 0, "P2": 2},
    "Technical Debt": {"P0": 0, "P1": 0, "P2": 1},
}


def _scores() -> subprocess.CompletedProcess:
    """Run compute_scores.py with the fixed payload. Return the process."""
    return subprocess.run([sys.executable, str(COMPUTE_SCORES)], input=json.dumps(PAYLOAD),
                          capture_output=True, text=True)


def test_compute_scores_gives_the_same_output_before_and_after_a_gate_writes_marks(tmp_path):
    before = _scores()
    assert before.returncode == 0, before.stderr
    _root, record_path, record = joined(tmp_path)
    key = keys_of_type(record, "bare-except")[0]
    marks = marks_file(tmp_path, {key: entry("fix", sha_of(record, key))}, record["commit"])
    proc = run_gate(record_path, marks)
    assert proc.returncode == 0, f"the gate did not write marks: {proc.stderr}"
    assert load_record(record_path)["marks"] is not None, "the record holds no marks"
    after = _scores()
    assert after.returncode == 0, after.stderr
    assert after.stdout == before.stdout, (before.stdout, after.stdout)


def test_no_score_script_names_the_record_the_marks_file_a_judgment_or_a_mark():
    offenders = {}
    for script in sorted(SCRIPTS.glob("*.py")):
        text = script.read_text(encoding="utf-8")
        hits = [name for name in NAMED if name in text]
        if hits:
            offenders[script.name] = hits
    assert not offenders, f"score scripts name a review-findings name: {offenders}"