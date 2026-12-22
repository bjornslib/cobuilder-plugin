"""The page script builds the marks file (slice 5 of review-findings-feedback, epic E2).

Each case runs `shared/review_findings_lib/page.js` under node: `node --check`, `buildMarks` on
rows of `fix`, `drop`, and `undecided`, and `copyText` with a clipboard that accepts, refuses,
or is absent. The script is inline in the report and loads no other file (slice 4 owns that).
"""
from __future__ import annotations

import shutil

import pytest

from _review_findings_page_support import (COMMIT, MAKE_BOX, RECORD_NAME, call_build_marks,
                                           call_copy_text, node_check, row, run_page)

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node is not on PATH")

FIX_SHA = "1" * 40
DROP_SHA = "2" * 40
UNDECIDED_SHA = "3" * 40


def test_node_check_passes_on_page_js():
    proc = node_check()
    assert proc.returncode == 0, proc.stderr


def test_build_marks_lists_only_the_fix_and_drop_rows(tmp_path):
    rows = [row("habit|a.py|111111111111", FIX_SHA, "fix"),
            row("habit|b.py|222222222222", DROP_SHA, "drop"),
            row("structure:crowded|c.py|333333333333", UNDECIDED_SHA, "undecided")]
    result = call_build_marks(tmp_path, rows)
    marks = result["marks"]
    assert set(marks) == {"habit|a.py|111111111111", "habit|b.py|222222222222"}, marks
    assert marks["habit|a.py|111111111111"] == {"mark": "fix", "file_sha": FIX_SHA}, marks
    assert marks["habit|b.py|222222222222"] == {"mark": "drop", "file_sha": DROP_SHA}, marks


def test_build_marks_carries_the_record_name_and_the_record_commit(tmp_path):
    rows = [row("habit|a.py|111111111111", FIX_SHA, "fix")]
    result = call_build_marks(tmp_path, rows)
    assert result["schema"] == 1, result
    assert result["record"] == RECORD_NAME, result
    assert result["record_commit"] == COMMIT, result


def test_a_row_left_at_its_preselected_mark_still_gives_an_entry(tmp_path):
    # A `debt` row preselects `fix` and a `false` row preselects `drop`. The person changed
    # neither, so both rows carry the mark render preselected. Both still give an entry.
    rows = [row("habit|debt.py|444444444444", FIX_SHA, "fix"),
            row("habit|false.py|555555555555", DROP_SHA, "drop")]
    result = call_build_marks(tmp_path, rows)
    marks = result["marks"]
    assert set(marks) == {"habit|debt.py|444444444444", "habit|false.py|555555555555"}, marks
    assert marks["habit|debt.py|444444444444"]["mark"] == "fix", marks
    assert marks["habit|false.py|555555555555"]["mark"] == "drop", marks


def test_build_marks_of_no_marked_rows_gives_an_empty_marks_object(tmp_path):
    result = call_build_marks(tmp_path, [row("structure:crowded|c.py|333333333333", UNDECIDED_SHA,
                                             "undecided")])
    assert result["marks"] == {}, result


def test_copy_text_uses_the_box_when_the_clipboard_refuses(tmp_path):
    out = call_copy_text(tmp_path, '{ writeText: () => Promise.reject(new Error("refused")) }')
    assert out["result"] == "box", out
    assert out["value"] == "MARKS-TEXT", out
    assert out["hidden"] is False, out


def test_copy_text_writes_the_clipboard_when_it_accepts(tmp_path):
    body = f"""(async () => {{
  {MAKE_BOX}
  const box = makeBox();
  const written = [];
  const clipboard = {{ writeText: (text) => {{ written.push(text); return Promise.resolve(); }} }};
  const result = await page.copyText("MARKS-TEXT", clipboard, box);
  console.log(JSON.stringify({{ result, written, hidden: box.hidden }}));
}})();"""
    out = run_page(tmp_path, body)
    assert out["result"] == "clipboard", out
    assert out["written"] == ["MARKS-TEXT"], out
    assert out["hidden"] is True, out


def test_copy_text_uses_the_box_when_there_is_no_clipboard(tmp_path):
    out = call_copy_text(tmp_path, "undefined")
    assert out["result"] == "box", out
    assert out["value"] == "MARKS-TEXT", out
    assert out["hidden"] is False, out