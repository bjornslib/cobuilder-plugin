"""Slice 12 (portfolio-status E2): the pull request refresh holds an epic open while a slice is open.

The procedure file `shared/pull-request-refresh.md` is prose that an agent follows. These checks read
its structure and run the commands it names. They never assert its wording. The one literal that a
check reads is the text argument of the `add-note` command, because the tracker stores that text.

Slice 13 extends this file with `shared/portfolio-report.md`. Slice 12 covers the refresh only.

Run with: uv run pytest tests/test_portfolio_doc_references.py -q
"""
from __future__ import annotations

import re
import subprocess
from pathlib import Path

import pytest

import _tracker_cli_support as support
from _tracker_port_support import FIXTURES, REPO_ROOT

REFRESH = REPO_ROOT / "shared" / "pull-request-refresh.md"
CODE_SPAN = re.compile(r"`([^`\n]+)`")
# A command of the file is a code span that holds `tracker.py <operation>`.
COMMAND = re.compile(r"tracker\.py\s+(?:--[a-z-]+(?:\s+\S+)?\s+)*([a-z][a-z-]+)")


def _commands(path: Path) -> list[tuple[str, str]]:
    """Return (operation, code span) for each `tracker.py` command in an inline code span or a fence."""
    text = path.read_text(encoding="utf-8")
    spans = CODE_SPAN.findall(text) + [line.strip() for line in text.splitlines() if "tracker.py" in line]
    found = []
    for span in spans:
        for match in COMMAND.finditer(span):
            found.append((match.group(1), span))
    return found


def _named_operations(path: Path) -> set[str]:
    return {operation for operation, _span in _commands(path)}


def test_every_operation_that_the_refresh_names_exists() -> None:
    support.assert_prose_ops_exist([REFRESH])


def test_the_refresh_names_add_note_for_the_epic_that_stays_open() -> None:
    named = _named_operations(REFRESH)

    assert "add-note" in named, f"the refresh names only {sorted(named)}"


def test_the_refresh_reads_the_slices_of_an_epic_before_it_closes_the_epic() -> None:
    named = _named_operations(REFRESH)

    assert named & {"list-slices", "get-slice"}, f"no operation reads a slice: {sorted(named)}"


def test_an_add_note_command_of_the_refresh_carries_the_partial_merge_note() -> None:
    notes = [span for operation, span in _commands(REFRESH) if operation == "add-note"]

    assert notes, "the refresh holds no add-note command"
    assert any("partial merge" in span for span in notes), notes


def test_the_refresh_keeps_the_close_path_for_a_whole_closed_epic() -> None:
    named = _named_operations(REFRESH)

    assert {"set-epic-state", "set-pull-request-state", "list-pull-requests"} <= named


def test_add_note_with_partial_merge_leaves_an_epic_open_in_the_tracker(tmp_path: Path) -> None:
    config = support.fake_config(tmp_path, FIXTURES / "corpus", tmp_path / "state.json")

    support.ok(support.cli(config, tmp_path, "add-note", "demo-E1", "partial merge"))

    epics = {epic["id"]: epic for epic in support.ok(support.cli(config, tmp_path, "list-epics"))}
    assert epics["demo-E1"]["lifecycle"] == "open"


@pytest.mark.parametrize("operation", ["add-note", "list-slices"])
def test_the_operations_that_slice_12_needs_exist_in_the_cli(operation: str) -> None:
    assert operation in support.cli_ops()


# ---- slice 13: shared/portfolio-report.md, the session procedure for "what is the status of the portfolio" ----
#
# The file is prose that an agent follows. These checks read its structure and run the commands it names.
# They assert no wording. The checks that read a literal read the name of a command, a key of the
# `doctor` output, a file name, or a link target, because code or a reader resolves each of them.

REPORT_PROCEDURE = REPO_ROOT / "shared" / "portfolio-report.md"
REPORT_SCRIPT = REPO_ROOT / "shared" / "portfolio_report.py"
REPORT_COMMAND = re.compile(r"portfolio_report\.py\s+(?:--[a-z-]+(?:\s+\S+)?\s+)*(<[a-z-]+>|[a-z][a-z0-9_-]*)")
MARKDOWN_LINK = re.compile(r"\]\(([^)\s]+)\)")
EVIDENCE_COMMANDS = {"evidence", "integration"}


def _procedure_text() -> str:
    assert REPORT_PROCEDURE.is_file(), "shared/portfolio-report.md does not exist"
    return REPORT_PROCEDURE.read_text(encoding="utf-8")


def _report_mentions(text: str) -> list[tuple[int, str]]:
    """Return (offset, word after `portfolio_report.py`) for each mention in the file."""
    return [(m.start(), m.group(1)) for m in REPORT_COMMAND.finditer(text)]


def _first(text: str, pattern: str) -> int:
    match = re.search(pattern, text)
    assert match, f"portfolio-report.md has no mention that matches {pattern!r}"
    return match.start()


def _slug(heading: str) -> str:
    return re.sub(r"[^a-z0-9 -]", "", heading.strip().lower()).replace(" ", "-")


def test_the_portfolio_report_procedure_file_exists() -> None:
    assert REPORT_PROCEDURE.is_file(), "shared/portfolio-report.md does not exist"
    assert REPORT_PROCEDURE.read_text(encoding="utf-8").strip(), "shared/portfolio-report.md is empty"


def test_every_tracker_operation_that_the_portfolio_report_names_exists() -> None:
    _procedure_text()

    support.assert_prose_ops_exist([REPORT_PROCEDURE])


def test_the_portfolio_report_names_the_doctor_operation() -> None:
    named = _named_operations_of_report()

    assert "doctor" in named, f"the procedure names only {sorted(named)}"


def _named_operations_of_report() -> set[str]:
    _procedure_text()
    return _named_operations(REPORT_PROCEDURE)


def test_the_portfolio_report_names_the_store_key_that_doctor_prints() -> None:
    text = _procedure_text()
    spans = CODE_SPAN.findall(text)

    assert any("store" in span for span in spans), "no code span names the `store` key of `doctor`"


def test_the_portfolio_report_names_both_evidence_commands_and_the_report() -> None:
    mentions = {word for _offset, word in _report_mentions(_procedure_text())}

    assert EVIDENCE_COMMANDS <= mentions, f"the procedure names only {sorted(mentions)}"
    assert mentions - EVIDENCE_COMMANDS, "the procedure names no report command with a portfolio name"


def test_every_portfolio_report_subcommand_that_the_procedure_names_exists(tmp_path: Path) -> None:
    named = {word for _offset, word in _report_mentions(_procedure_text())} & EVIDENCE_COMMANDS
    assert named == EVIDENCE_COMMANDS, f"the procedure names {sorted(named)} of {sorted(EVIDENCE_COMMANDS)}"

    evidence = subprocess.run(
        ["uv", "run", str(REPORT_SCRIPT), "evidence"], input="[]", cwd=tmp_path, capture_output=True, text=True, timeout=180
    )
    integration = subprocess.run(
        ["uv", "run", str(REPORT_SCRIPT), "integration", "--help"], cwd=tmp_path, capture_output=True, text=True, timeout=180
    )

    assert evidence.returncode == 0, evidence.stderr
    assert integration.returncode == 0, integration.stderr


def test_the_portfolio_report_runs_the_steps_in_order() -> None:
    text = _procedure_text()
    mentions = _report_mentions(text)
    doctor = _first(text, r"tracker\.py\s+doctor")
    refresh = _first(text, r"pull-request-refresh")
    evidence = min(offset for offset, word in mentions if word == "evidence") if any(w == "evidence" for _o, w in mentions) else -1
    integration = min(offset for offset, word in mentions if word == "integration") if any(w == "integration" for _o, w in mentions) else -1
    reports = [offset for offset, word in mentions if word not in EVIDENCE_COMMANDS]

    assert evidence >= 0, "the procedure does not name the `evidence` command"
    assert integration >= 0, "the procedure does not name the `integration` command"
    assert reports, "the procedure does not name the report command"
    assert doctor < refresh < evidence < integration < max(reports), (
        f"order of doctor, refresh, evidence, integration, report: {doctor}, {refresh}, {evidence}, {integration}, {max(reports)}"
    )


def test_the_portfolio_report_runs_the_refresh_through_its_procedure_file() -> None:
    text = _procedure_text()
    targets = [target.split("#")[0] for target in MARKDOWN_LINK.findall(text)]

    assert "pull-request-refresh.md" in targets, f"the procedure links to {targets}"


def test_every_link_of_the_portfolio_report_resolves() -> None:
    text = _procedure_text()
    links = MARKDOWN_LINK.findall(text)
    problems = []
    for link in links:
        if re.match(r"[a-z]+://", link):
            continue
        target, _, anchor = link.partition("#")
        path = (REPORT_PROCEDURE.parent / target) if target else REPORT_PROCEDURE
        if not path.is_file():
            problems.append(f"{link}: no file {path}")
        elif anchor:
            headings = [_slug(line.lstrip("#")) for line in path.read_text(encoding="utf-8").splitlines() if line.startswith("#")]
            if anchor not in headings:
                problems.append(f"{link}: no heading {anchor}")

    assert links, "the procedure holds no link"
    assert not problems, problems


def test_the_portfolio_report_gives_the_viewer_link_in_one_numbered_step() -> None:
    """Slice 15 reverses the rule of slice 13. The viewer link now sits in exactly one numbered step."""
    text = _procedure_text()
    steps = re.findall(r"^\d+\.\s.*$", text, flags=re.MULTILINE)

    holding = [step for step in steps if "#/portfolio/<name>" in step]

    assert len(holding) == 1, f"the viewer link sits in {len(holding)} numbered steps, not one"
    assert text.count("#/portfolio/<name>") == 1, "the viewer link appears outside its numbered step"


def test_the_portfolio_report_refresh_step_reads_the_store_of_doctor() -> None:
    """The refresh needs a readable store. The procedure must tie the refresh to `store: ok` and name the repair of an unreadable store."""
    text = _procedure_text()

    assert "unreadable" in text, "the procedure does not name an unreadable store"
    assert "tracker-adapter-beads.md" in text or "tracker-usage.md" in text, "the procedure names no repair file for an unreadable store"
