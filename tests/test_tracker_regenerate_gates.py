"""Regeneration of the Gate 4 sub-lines and the view lines of 00-status.md."""

from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "shared"))

from gate_status import parse_gate4_substeps, parse_status_gates  # noqa: E402
from tracker_port import FakeAdapter  # noqa: E402
from tracker_port.regenerate import regenerate  # noqa: E402

FIXTURES_DIR = Path(__file__).resolve().parent / "fixtures" / "tracker"
PROGRAM = "beads-storage-mini"
STATUS_TEXT = """# Status

- Gate 1 — Intent: pending
- Gate 2 — Design: pending
  view: #/old/route
- Gate 4 — Slices: pending
  - 4a Slice plan: pending
  - 4b Epic designs: n/a
  - 4c Blind rubrics: pending

## Slices

- [ ] Slice 1 — Lists programs from the tree   score: —   note: —
"""


def _setup(tmp_path: Path, envelope: dict) -> tuple[FakeAdapter, Path, Path]:
    corpus = tmp_path / "corpus"
    shutil.copytree(FIXTURES_DIR / "regenerate-corpus", corpus)
    records = json.loads((corpus / "program.json").read_text(encoding="utf-8"))
    records[0]["envelope"] = envelope
    (corpus / "program.json").write_text(json.dumps(records), encoding="utf-8")
    plans = tmp_path / "plans"
    shutil.copytree(FIXTURES_DIR / "plans", plans)
    status = plans / PROGRAM / "00-status.md"
    status.write_text(STATUS_TEXT, encoding="utf-8")
    return FakeAdapter(corpus), plans, status


def test_sub_lines_take_the_envelope_values(tmp_path: Path) -> None:
    port, plans, status = _setup(tmp_path, {"gate4a": "APPROVED 2026-12-12", "gate4c": "in progress"})
    regenerate(port, PROGRAM, plans)
    text = status.read_text(encoding="utf-8")
    assert parse_gate4_substeps(text) == {
        "4a": "APPROVED 2026-12-12",
        "4b": "n/a",
        "4c": "in progress",
    }
    assert "  - 4a Slice plan: APPROVED 2026-12-12\n" in text


def test_view_line_is_inserted_and_replaced(tmp_path: Path) -> None:
    envelope = {"gate_view_1": "#/design/one", "gate_view_2": "#/design/two", "gate_view_4a": "#/plan"}
    port, plans, status = _setup(tmp_path, envelope)
    regenerate(port, PROGRAM, plans)
    text = status.read_text(encoding="utf-8")
    lines = text.splitlines()
    assert lines[lines.index("- Gate 1 — Intent: pending") + 1] == "  view: #/design/one"
    assert lines[lines.index("- Gate 2 — Design: pending") + 1] == "  view: #/design/two"
    assert lines[lines.index("  - 4a Slice plan: pending") + 1] == "    view: #/plan"
    assert "#/old/route" not in text
    assert {g["n"]: g["view"] for g in parse_status_gates(text)}["1"] == "#/design/one"


def test_second_run_is_a_no_op(tmp_path: Path) -> None:
    envelope = {"gate_view_1": "#/design/one", "gate4a": "APPROVED 2026-12-12", "gate_view_4a": "#/plan"}
    port, plans, status = _setup(tmp_path, envelope)
    regenerate(port, PROGRAM, plans)
    first = status.read_bytes()
    regenerate(port, PROGRAM, plans)
    assert status.read_bytes() == first


def test_gate_without_a_view_key_keeps_its_lines(tmp_path: Path) -> None:
    port, plans, status = _setup(tmp_path, {"gate_view_1": "", "gate1": "passed"})
    regenerate(port, PROGRAM, plans)
    text = status.read_text(encoding="utf-8")
    head = STATUS_TEXT.split("## Slices")[0]
    assert text.split("## Slices")[0] == head.replace("Intent: pending", "Intent: passed")
