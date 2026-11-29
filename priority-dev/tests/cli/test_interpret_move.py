"""Slice 2: the moved interpreter gives the base reading for a stored stop.

GREEN moves this file to ``tests/cli/test_interpret_move.py``. The expected
JSON was captured at slice base with the same committed fixture, D1 program,
and one-reply DummyLM. No live model call is possible.
"""
from __future__ import annotations

import importlib.util
import json
from pathlib import Path


def _priority_dev() -> Path:
    for parent in Path(__file__).resolve().parents:
        if (parent / "src" / "priority").is_dir() and (parent / "pyproject.toml").is_file():
            return parent
    raise AssertionError("could not find the priority-dev project root")


PRIORITY_DEV = _priority_dev()
D1 = PRIORITY_DEV / "probes" / "programs" / "gepa-armC3s-seeded-budget5-seed7.json"
TRANSCRIPT = PRIORITY_DEV / "fixtures" / "made-up" / "waiting-question.jsonl"
BASE_READING = {
    "status": "done",
    "needs_human": False,
    "priority": "P3",
    "steps": [],
    "abstain": None,
    "stop_kind": "turn_end",
}
BASE_JSON = json.dumps(BASE_READING, indent=2) + "\n"


def test_d1_interpret_prints_the_base_reading(monkeypatch, capsys):
    # Tie the behavior check to the move: this new path is absent at RED.
    try:
        spec = importlib.util.find_spec("priority.interpreter.interpret_stop")
    except ImportError as exc:
        raise AssertionError(f"the interpreter package did not import: {exc}") from exc
    assert spec is not None, (
        "priority.interpreter.interpret_stop does not exist; the interpreter module has not moved"
    )
    assert D1.is_file(), f"the saved D1 program is missing: {D1}"
    assert TRANSCRIPT.is_file(), f"the stored transcript is missing: {TRANSCRIPT}"

    try:
        from dspy.utils import DummyLM
        from priority import cli, interpreter
    except Exception as exc:
        raise AssertionError(f"the stub model, CLI, or interpreter failed to import: {exc}") from exc

    lm = DummyLM([{"status": "done", "needs_human": "false", "steps": "[]", "priority": "P3"}])
    monkeypatch.setattr(interpreter, "interpreter_lm", lambda *args, **kwargs: lm)
    try:
        code = cli.main(["interpret", str(TRANSCRIPT), "--program", str(D1)])
    except SystemExit as exc:
        code = exc.code
    captured = capsys.readouterr()

    assert code == 0, f"priority interpret exited {code}: {captured.out}{captured.err}"
    assert len(lm.history) == 1, "D1 did not make exactly one stub-model call"
    assert captured.out == BASE_JSON, (
        "priority interpret changed the base reading:\n"
        f"expected:\n{BASE_JSON}actual:\n{captured.out}"
    )
