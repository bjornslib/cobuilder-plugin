"""The page script builds the marks file (slice 5 of review-findings-feedback, epic E2).

Each case runs `shared/review_findings_lib/page.js` under node: `node --check`, `buildMarks` on
rows of `fix`, `drop`, and `undecided`, and `copyText` with a clipboard that accepts, refuses,
or is absent. The Copy flow cases run the whole flow under a stub DOM and under the real
rendered report, so `readRows` runs for real. The sync case changes the radio of one copy of a
key and fires the change event, so the mark sync runs for real. The script is inline in the
report and loads no other file (slice 4 owns that).
"""
from __future__ import annotations

import json
import shutil

import pytest

from _review_findings_dom_support import (call_copy_flow, call_sync_flow, dom_row,
                                          dom_row_from_parsed, sync_row)
from _review_findings_html_support import parse
from _review_findings_page_support import (COMMIT, MAKE_BOX, RECORD_NAME, call_build_marks,
                                           call_copy_text, node_check, row, run_page)
from _review_findings_render_support import build_record, make_report, run_render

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


def _paired_judged_key(parsed) -> tuple[str, dict]:
    """Return the key of a finding that has both an example row and a list row and a judgment
    that recommends fix or drop, together with its list row."""
    by_key: dict[str, list[dict]] = {}
    for item in parsed.rows:
        by_key.setdefault(item["attrs"]["data-key"], []).append(item)
    for key in sorted(by_key):
        rows = by_key[key]
        listed = next((item for item in rows if item["in_details"]), None)
        if len(rows) > 1 and listed is not None and listed["attrs"].get("data-judgment") != "unjudged":
            return key, listed
    raise AssertionError(f"no paired key judged for a fix or drop mark: {sorted(by_key)}")


def test_a_mark_on_the_list_copy_reaches_the_marks_file(tmp_path):
    # The example copy of the key holds no checked radio; the mark sits only on the list copy.
    # Copy must still list it. The control row proves the flow lists marks at all.
    key = "habit|listed.py|" + "2" * 12
    control_key = "habit|control.py|" + "3" * 12
    example = dom_row(key, DROP_SHA, "")
    listed = dom_row(key, DROP_SHA, "fix")
    control = dom_row(control_key, FIX_SHA, "drop")
    out = call_copy_flow(tmp_path, [example, listed, control])
    marks = json.loads(out["text"])["marks"]
    assert marks.get(key) == {"mark": "fix", "file_sha": DROP_SHA}, marks
    assert marks.get(control_key) == {"mark": "drop", "file_sha": FIX_SHA}, marks


def test_a_mark_on_the_list_copy_reaches_the_marks_file_of_the_rendered_report(tmp_path):
    # Render the sample record, then take the state a click on the list copy leaves: the
    # example copy of the key holds no checked radio and the mark sits on the list copy.
    report = make_report(tmp_path)
    proc = run_render(build_record(tmp_path), report)
    assert proc.returncode == 0, proc.stderr
    parsed = parse(report.read_text(encoding="utf-8"))
    key, listed = _paired_judged_key(parsed)
    for item in parsed.rows:
        if item["attrs"]["data-key"] == key and not item["in_details"]:
            item["radios"] = [{**radio, "checked": False} for radio in item["radios"]]
    root = parsed.roots[0]["attrs"]
    out = call_copy_flow(tmp_path, [dom_row_from_parsed(item) for item in parsed.rows],
                         root["data-record"], root["data-record-commit"])
    marks_file = json.loads(out["text"])
    assert marks_file["record"] == root["data-record"], marks_file
    assert marks_file["record_commit"] == root["data-record-commit"], marks_file
    assert marks_file["marks"].get(key) == {"mark": listed["attrs"]["data-recommended"],
                                            "file_sha": listed["attrs"]["data-file-sha"]}, marks_file


def test_a_mark_set_on_the_example_row_reaches_the_marks_file_in_either_copy_order(tmp_path):
    # A mark set on the example row leaves the list copy of the same key unchecked. Copy must
    # list the mark however the two copies of the key are ordered in the document.
    key = "habit|example.py|" + "1" * 12
    example = dom_row(key, UNDECIDED_SHA, "drop")
    listed = dom_row(key, UNDECIDED_SHA, "")
    first = call_copy_flow(tmp_path, [example, listed])
    marks = json.loads(first["text"])["marks"]
    assert marks.get(key) == {"mark": "drop", "file_sha": UNDECIDED_SHA}, marks
    second = call_copy_flow(tmp_path, [listed, example])
    marks = json.loads(second["text"])["marks"]
    assert marks.get(key) == {"mark": "drop", "file_sha": UNDECIDED_SHA}, marks


def test_a_change_on_one_copy_reaches_the_other_copy_and_keeps_the_recommended_text(tmp_path):
    # One key, two rows as render gives them: the example row and its copy in the closed list.
    # Each row holds its own radio group name, and both start at the recommended mark of the
    # row. A change on either copy shows on the other, in both directions. The chip text of
    # the recommended mark stays what render wrote it.
    key = "habit|sync.py|" + "4" * 12
    rows = [sync_row(key, FIX_SHA, "mark-" + key + "-example", "fix", "fix"),
            sync_row(key, FIX_SHA, "mark-" + key + "-list", "fix", "fix")]
    for copy, mark in ((0, "drop"), (1, "undecided")):
        out = call_sync_flow(tmp_path, rows, copy, mark)
        assert out[copy]["checked"] == mark, out
        assert out[1 - copy]["checked"] == mark, out
        assert [item["chip"] for item in out] == ["fix", "fix"], out