"""A slice that the tracker holds and 00-status.md lacks gets its line from the generator."""

from __future__ import annotations

import re
from pathlib import Path

from test_tracker_regenerate import PROGRAM, STATUS, _copy_plans, _run

LINE = re.compile(r"^- \[(?:x| )\] Slice (\d+) ")


def _slice_lines(path: Path) -> list[str]:
    return [line for line in path.read_text(encoding="utf-8").splitlines() if LINE.match(line)]


def _without(path: Path, *numbers: str) -> None:
    lines = path.read_text(encoding="utf-8").splitlines(keepends=True)
    path.write_text("".join(x for x in lines if not ((m := LINE.match(x)) and m[1] in numbers)), encoding="utf-8")


def _numbers(lines: list[str]) -> list[str]:
    return [LINE.match(line)[1] for line in lines]


def test_a_missing_slice_line_is_inserted_in_table_order_with_its_state(tmp_path: Path) -> None:
    status = _copy_plans(tmp_path) / PROGRAM / STATUS
    _run(tmp_path / "plans")
    whole = _slice_lines(status)
    prose = [x for x in status.read_text(encoding="utf-8").splitlines() if not LINE.match(x)]
    for number in _numbers(whole):
        _without(status, number)
        _run(tmp_path / "plans")
        lines = _slice_lines(status)
        assert _numbers(lines) == _numbers(whole)
        # The box, the score, and the attempt come from the record.
        assert [re.search(r"score: (.*?)   note", x)[1] for x in lines] == [re.search(r"score: (.*?)\s+note", x)[1] for x in whole]
        assert [x[3] for x in lines] == [x[3] for x in whole]
        assert [x for x in status.read_text(encoding="utf-8").splitlines() if not LINE.match(x)] == prose


def test_a_second_run_adds_nothing(tmp_path: Path) -> None:
    status = _copy_plans(tmp_path) / PROGRAM / STATUS
    _without(status, "2")
    _run(tmp_path / "plans")
    once = status.read_bytes()
    _run(tmp_path / "plans")
    assert status.read_bytes() == once


def test_a_status_file_with_no_slice_list_gets_none(tmp_path: Path) -> None:
    status = _copy_plans(tmp_path) / PROGRAM / STATUS
    _without(status, *_numbers(_slice_lines(status)))
    _run(tmp_path / "plans")
    assert _slice_lines(status) == []
