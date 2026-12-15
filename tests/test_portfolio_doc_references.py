"""Slice 12 (portfolio-status E2): the pull request refresh holds an epic open while a slice is open.

The procedure file `shared/pull-request-refresh.md` is prose that an agent follows. These checks read
its structure and run the commands it names. They never assert its wording. The one literal that a
check reads is the text argument of the `add-note` command, because the tracker stores that text.

Slice 13 extends this file with `shared/portfolio-report.md`. Slice 12 covers the refresh only.

Run with: uv run pytest tests/test_portfolio_doc_references.py -q
"""
from __future__ import annotations

import re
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
