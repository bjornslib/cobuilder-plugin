"""Slice 6, E2: a Pi or OMP session file gives a stop brief of its active branch.

Contract, per `epic-E2-design.md` (slice 6, Test Plan):

- `build_brief(read_transcript(<pi or omp file>), stop=N)` builds the brief of the active branch only. A
  compaction or a branch summary after a stop shows as a client line of that stop. The call of `priority_read`
  and its result are not in any brief. Thinking is not in any brief.
- `uv run priority brief <session file>` exits 0 and prints the brief of the last stop. With `--stop 1` it prints
  the first stop. No dialect flag exists.
"""
from __future__ import annotations

import subprocess

import pytest

from brief_support import PRIORITY_DEV, brief_api, require
from pi_session_support import OMP_FIXTURES, PI_FIXTURES, read_pi

BRANCHED = PI_FIXTURES / "branched-session.jsonl"
OMP = OMP_FIXTURES / "session.jsonl"

NEVER = ["priority_read", "READING-MARKER", "ABANDONED", "THINKING-MARKER", "PRIORITY-MARK-MARKER",
         "CUSTOM-ROLE-MARKER", "SYSTEM-ROLE-MARKER", "ADVISOR-NOTE", "MEMORY-RECALL-MARKER"]


def brief_of(path, stop=None):
    brief = brief_api().build_brief(read_pi(path), stop)
    assert type(brief).__name__ == "StopBrief", f"expected a StopBrief, got {brief!r}"
    return brief


def summary_lines(brief) -> list[str]:
    return [line.text for line in brief.after_stop if line.source == "summary"]


def item_types(brief) -> list[str]:
    return [item.type for item in brief.items]


# ---- 1. The brief of a Pi file ---------------------------------------------------

def test_the_first_stop_of_a_pi_file_is_the_reply_before_the_compaction():
    brief = brief_of(BRANCHED, 1)
    assert brief.ask.text.strip() == "Add email validation to the signup form."
    assert brief.final.strip() == "Active branch: the email check is in form.py."
    assert item_types(brief) == ["text", "tool"]
    tool = brief.items[1]
    assert (tool.tool, tool.result, tool.is_error) == ("read", "def validate(): pass", False)
    assert "form.py" in tool.input


def test_the_compaction_shows_as_a_summary_line_and_is_not_a_client_error():
    brief = brief_of(BRANCHED, 1)
    assert summary_lines(brief) == ["COMPACTED-SUMMARY the form got an email check."]
    assert "[summary] COMPACTED-SUMMARY the form got an email check." in brief.for_model()
    assert brief.stop_source == "agent"
    assert brief.client_messages == ()
    assert "CLIENT MESSAGE:" not in brief.for_model()


def test_the_second_stop_runs_from_the_ask_after_the_compaction():
    brief = brief_of(BRANCHED, 2)
    assert brief.ask.text.strip() == "Now add a phone check."
    assert brief.final.strip() == "Phone check added; 5 tests pass."
    assert item_types(brief) == ["text", "text", "tool"]
    tool = brief.items[2]
    assert tool.tool == "bash" and "pytest -q" in tool.input
    assert "5 passed" in tool.result and "in 0.2s" in tool.result


def test_the_branch_summary_shows_as_a_summary_line_after_the_second_stop():
    brief = brief_of(BRANCHED, 2)
    assert summary_lines(brief) == ["BRANCH-SUMMARY the engineer left a side branch."]
    assert "[summary] BRANCH-SUMMARY the engineer left a side branch." in brief.for_model()
    assert brief.stop_source == "agent"


def test_the_last_stop_is_the_reply_after_the_branch_summary():
    brief = brief_of(BRANCHED)
    assert brief.final.strip() == "After the summary: all checks are in place."
    assert brief.ask.text.strip() == "Now add a phone check."
    assert brief_of(BRANCHED, 3).for_model() == brief.for_model()
    assert summary_lines(brief) == []


@pytest.mark.parametrize("stop", [1, 2, 3, None])
def test_no_dropped_entry_reaches_any_brief_of_the_pi_file(stop):
    text = brief_of(BRANCHED, stop).for_model()
    for marker in NEVER:
        assert marker not in text, f"{marker} reached the brief of stop {stop}"


def test_the_brief_names_the_session_id_of_the_header():
    assert brief_of(BRANCHED, 1).session_id == "pi-branched-0001"


# ---- 2. The brief of an OMP file -------------------------------------------------

def test_the_first_stop_of_an_omp_file():
    brief = brief_of(OMP, 1)
    assert brief.ask.text.strip() == "Check the billing report totals."
    assert brief.final.strip() == "The totals match: 120."
    assert item_types(brief) == ["text", "tool"]
    tool = brief.items[1]
    assert (tool.tool, tool.result, tool.is_error) == ("read", "Error: report.csv not found", True)
    assert summary_lines(brief) == ["OMP-COMPACTION the report was read and the totals match."]
    assert brief.stop_source == "agent"


def test_the_last_stop_of_an_omp_file_leaves_the_priority_read_call_out():
    brief = brief_of(OMP)
    assert brief.ask.text.strip() == "Now check the tax column."
    assert brief.final.strip() == "The tax column is correct."
    assert item_types(brief) == ["text"]
    assert brief.items[0].text.strip() == "Reading the priority output."
    assert brief.session_id == "0b1c2d3e-aaaa-7bbb-8ccc-000000000001"


@pytest.mark.parametrize("stop", [1, None])
def test_no_dropped_entry_reaches_any_brief_of_the_omp_file(stop):
    text = brief_of(OMP, stop).for_model()
    for marker in NEVER + ["OMP-READING-MARKER"]:
        assert marker not in text, f"{marker} reached the brief of stop {stop}"


# ---- 3. A redacted copy of a real session ----------------------------------------

REAL = {
    "pi": (PI_FIXTURES / "redacted-real-session.jsonl", "made-up text 55", "made-up text 66"),
    "omp": (OMP_FIXTURES / "redacted-real-session.jsonl", "made-up text 20", "made-up text 30"),
}


@pytest.mark.parametrize("host", REAL)
def test_a_redacted_real_session_gives_a_brief_of_its_last_stop(host):
    path, ask, final = REAL[host]
    brief = brief_of(path)
    assert brief.ask.text.strip() == ask
    assert brief.final.strip() == final
    assert item_types(brief) == ["tool"]
    assert brief.items[0].result == ("made-up text 62" if host == "pi" else "made-up text 27")


# ---- 4. The command ---------------------------------------------------------------

def run_brief(capsys, path, *args) -> str:
    cli = require("priority.cli")
    try:
        code = cli.main(["brief", str(path), *args])
    except Exception as exc:  # noqa: BLE001 (the red state raises SessionFileError)
        raise AssertionError(f"priority brief cannot read {path.name}: {type(exc).__name__}: {exc}") from exc
    out = capsys.readouterr().out
    assert code == 0
    return out


def test_the_brief_command_prints_the_last_stop_of_a_pi_file(capsys):
    out = run_brief(capsys, BRANCHED)
    assert "After the summary: all checks are in place." in out
    assert "HUMAN ASKED:" in out
    assert "Active branch" not in out


def test_the_brief_command_with_stop_1_prints_the_first_stop(capsys):
    out = run_brief(capsys, BRANCHED, "--stop", "1")
    assert "Add email validation to the signup form." in out
    assert "Active branch: the email check is in form.py." in out
    assert "COMPACTED-SUMMARY the form got an email check." in out
    assert "Phone check added" not in out


def test_the_brief_command_prints_a_brief_for_an_omp_file(capsys):
    out = run_brief(capsys, OMP)
    assert "The tax column is correct." in out
    out_first = run_brief(capsys, OMP, "--stop", "1")
    assert "The totals match: 120." in out_first
    for marker in NEVER:
        assert marker not in out and marker not in out_first


@pytest.mark.parametrize("host", REAL)
def test_the_brief_command_prints_a_brief_for_a_redacted_real_session(capsys, host):
    path, ask, final = REAL[host]
    out = run_brief(capsys, path)
    assert ask in out and final in out


def test_uv_run_priority_brief_prints_the_first_stop_of_a_pi_session_file():
    result = subprocess.run(
        ["uv", "run", "priority", "brief", "fixtures/made-up/pi/branched-session.jsonl", "--stop", "1"],
        cwd=PRIORITY_DEV, capture_output=True, text=True, check=False,
    )
    assert result.returncode == 0, result.stderr
    assert "Active branch: the email check is in form.py." in result.stdout
    assert "Phone check added" not in result.stdout
