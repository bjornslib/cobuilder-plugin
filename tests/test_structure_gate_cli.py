"""The structure gate through the CLI, verify_gate.py --plan <dir> --slice <N>.

Slice 5 of structure-tidy-step/E1. The --slice option runs the agent-use check,
then the structure gate. It reads the newest attempt file of the slice and the
records of the fake tracker adapter. It prints the reason and exits 1 when the
gate fails.

The scenario is one plan with slice 5, a PASS attempt that holds one confirmed
Structure item, and no record that fixes or records that item. The agent-use
check passes, so the exit code comes from the structure gate alone.

Run with: uv run pytest tests/test_structure_gate_cli.py -q
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent
VERIFY_GATE_PATH = REPO_ROOT / "plugins" / "implement" / "scripts" / "verify_gate.py"

SLUG = "demo"
KEY = "name-stem-cluster|src/app|widget"
SLICES_MD = """# Slices: demo

| # | Epic | Slice | Ends with | Score | State |
|---|---|---|---|---|---|
| | **`demo/E1` — Epic one.** prose | | | | |
| 5 | `demo/E1` | the structure gate | ends | — | pending |
"""
EPIC_ROW = {
    "id": "demo-E1", "kind": "epic", "parent": "demo", "blocked_by": [],
    "lifecycle": "open", "assignee": None, "envelope": {}, "external_ref": None,
}
SLICE_ROW = {
    "id": "demo-E1-s5", "kind": "slice", "parent": "demo-E1", "blocked_by": [],
    "lifecycle": "in_progress", "assignee": None, "envelope": {}, "external_ref": None,
}
ATTEMPT = f"""## Validation Result — PASS
Slice: 5  |  Attempt: 1  |  Score: 0.95

### Structure

Script: 1 findings, 0 not analysed.

- [confirmed] name-stem-cluster src/app/widget.py
  Key: {KEY}
  Scope: outside
  Evidence: src/app/widget.py:1
  Reason: one line of reason

Contract drift: none
Cohesion: src/app/widget.py has one reason to change, and it fits.
Dependencies: none
"""


@pytest.fixture
def plan(tmp_path: Path) -> Path:
    """A repo with docs/plans/demo, a fake tracker config, and the PASS attempt of slice 5."""
    repo = tmp_path / "repo"
    plan_dir = repo / "docs" / "plans" / SLUG
    plan_dir.mkdir(parents=True)
    (plan_dir / "04-slices.md").write_text(SLICES_MD, encoding="utf-8")

    corpus = tmp_path / "corpus"
    corpus.mkdir()
    (corpus / "program.json").write_text("[]", encoding="utf-8")
    (corpus / "prs.json").write_text("[]", encoding="utf-8")
    (corpus / "epics.json").write_text(json.dumps([EPIC_ROW]), encoding="utf-8")
    (corpus / "slices.json").write_text(json.dumps([SLICE_ROW]), encoding="utf-8")
    (repo / ".cobuilder").mkdir()
    (repo / ".cobuilder" / "tracker.yaml").write_text(f"adapter: fake\ncorpus: {corpus}\n", encoding="utf-8")

    evidence = repo / ".cobuilder" / "rubrics" / SLUG / "evidence"
    evidence.mkdir(parents=True)
    (evidence.parent / "manifest.yaml").write_text(
        f"feature: {SLUG}\nthresholds:\n  accept: 0.90\n  investigate: 0.70\nmax_attempts: 3\n",
        encoding="utf-8",
    )
    (evidence / "slice-5-attempt-1.md").write_text(ATTEMPT, encoding="utf-8")
    return plan_dir


def run_gate(plan_dir: Path, *args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(VERIFY_GATE_PATH), "--plan", str(plan_dir), *args],
        capture_output=True,
        text=True,
        timeout=120,
    )


def test_slice_option_fails_and_names_an_unrouted_confirmed_key(plan):
    proc = run_gate(plan, "--slice", "5")
    assert proc.returncode == 1, proc.stdout + proc.stderr
    assert KEY in proc.stdout, proc.stdout
