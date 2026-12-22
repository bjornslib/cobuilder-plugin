"""The finding type blocks of the rendered report (slice 4 of review-findings-feedback, epic E2).

Each case writes a joined record and an HTML report that holds the marker pair, then runs the real render CLI.
"""
from __future__ import annotations

import json

import pytest

from _review_findings_render_support import (
    BEGIN, COMMIT, END, MARK_VALUES, RECOMMENDED, _finding, build_record, findings_by_type,
    make_report, parse, run_render)


def radio_groups(row: dict) -> list[tuple[str | None, list, list]]:
    """Return the radio groups of one row as (name, values, checked values)."""
    groups: dict[str | None, list[dict]] = {}
    for radio in row["radios"]:
        groups.setdefault(radio["name"], []).append(radio)
    return [(name, [r["value"] for r in radios], [r["value"] for r in radios if r["checked"]])
            for name, radios in groups.items()]


def _rendered(tmp_path, pairs: int = 1):
    """Render the sample record into the sample report. Return (parsed, report, record)."""
    record = build_record(tmp_path)
    report = make_report(tmp_path, pairs)
    proc = run_render(record, report)
    assert proc.returncode == 0, proc.stderr
    return parse(report.read_text(encoding="utf-8")), report, record


def _type_sections(parsed) -> list[dict]:
    return [section for section in parsed.sections if "data-type" in section["attrs"]]


def _sections(parsed) -> dict:
    return {section["attrs"]["data-type"]: section for section in _type_sections(parsed)}


def _record_findings(record) -> list[dict]:
    return json.loads(record.read_text(encoding="utf-8"))["findings"]


def test_one_section_for_each_type_with_family_and_count(tmp_path):
    parsed, _, _ = _rendered(tmp_path)
    grouped = findings_by_type()
    sections = _sections(parsed)
    assert sorted(sections) == sorted(grouped), sorted(sections)
    for type_, items in grouped.items():
        attrs = sections[type_]["attrs"]
        assert attrs.get("data-family") == items[0]["family"], (type_, attrs)
        assert attrs.get("data-count") == str(len(items)), (type_, attrs)


def test_section_header_shows_the_count_and_the_judgment_mix(tmp_path):
    sections = _sections(_rendered(tmp_path)[0])
    for type_, items in findings_by_type().items():
        header = sections[type_].get("header", {})
        values = sorted({item["judgment"]["value"] for item in items})
        mix = ", ".join(f"{v}: {sum(1 for i in items if i['judgment']['value'] == v)}" for v in values)
        assert header.get("count") == sections[type_]["attrs"]["data-count"] == str(len(items)), type_
        assert header.get("mix") == mix, (type_, header.get("mix"))


def test_examples_cover_both_paths_and_follow_the_confidence_rank(tmp_path):
    findings = [_finding(21, "unsafe-eval", "shared/alpha.py", 2, "debt"),
                _finding(22, "unsafe-eval", "shared/alpha.py", 4, "debt"),
                _finding(23, "unsafe-eval", "shared/beta.py", 6, "debt"),
                _finding(24, "unsafe-eval", "shared/beta.py", 8, "debt")]
    for finding, confidence in zip(findings, ("low", "high", "medium", None)):
        finding["judgment"]["confidence"] = confidence
    report = make_report(tmp_path)
    proc = run_render(build_record(tmp_path, findings), report)
    assert proc.returncode == 0, proc.stderr
    outside = [row for row in _sections(parse(report.read_text(encoding="utf-8")))["unsafe-eval"]["rows"]
               if not row["in_details"]]
    keys = {row["attrs"]["data-key"] for row in outside}
    assert {key.split("|")[1] for key in keys} == {"shared/alpha.py", "shared/beta.py"}, keys
    # The rank order high, medium, low, none puts the high and the medium first, one per path.
    assert keys == {findings[1]["key"], findings[2]["key"], findings[0]["key"]}, sorted(keys)


def test_three_example_rows_sit_outside_the_details_of_each_block(tmp_path):
    parsed, _, _ = _rendered(tmp_path)
    sections = _sections(parsed)
    for type_, items in findings_by_type().items():
        outside = [row for row in sections[type_]["rows"] if not row["in_details"]]
        assert len(outside) == min(3, len(items)), (type_, len(outside), len(items))


def test_details_is_closed_and_holds_one_row_for_each_finding_of_the_type(tmp_path):
    parsed, _, _ = _rendered(tmp_path)
    grouped = findings_by_type()
    for section in _type_sections(parsed):
        type_ = section["attrs"]["data-type"]
        lists = [d for d in parsed.details if d["section"] is section]
        assert len(lists) == 1 and "open" not in lists[0]["attrs"], (type_, len(lists))
        inside = [row for row in section["rows"] if row["in_details"]]
        assert len(inside) == len(grouped[type_]), (type_, len(inside))


def test_every_data_key_is_a_record_key_and_every_record_key_is_rendered(tmp_path):
    parsed, _, record = _rendered(tmp_path)
    keys = {f["key"] for f in _record_findings(record)}
    row_keys = {row["attrs"]["data-key"] for row in parsed.rows}
    listed = {row["attrs"]["data-key"] for row in parsed.rows if row["in_details"]}
    assert row_keys <= keys and listed == keys, (sorted(row_keys - keys), sorted(listed ^ keys))


@pytest.mark.parametrize("judgment", ["debt", "false", "accepted", "unjudged"])
def test_radio_group_starts_at_the_recommended_mark_of_its_judgment(tmp_path, judgment):
    parsed, _, _ = _rendered(tmp_path)
    rows = [row for row in parsed.rows if row["attrs"].get("data-judgment") == judgment]
    assert rows, f"no row with judgment {judgment}"
    for row in rows:
        attrs = row["attrs"]
        groups = radio_groups(row)
        assert len(groups) == 1, (attrs.get("data-key"), groups)
        _, values, checked = groups[0]
        assert sorted(values) == sorted(MARK_VALUES), attrs.get("data-key")
        assert checked == [RECOMMENDED[judgment]] == [attrs["data-recommended"]], attrs


def test_example_row_and_list_row_of_one_key_share_one_radio_group(tmp_path):
    parsed, _, _ = _rendered(tmp_path)
    by_key: dict[str, list[dict]] = {}
    for row in parsed.rows:
        by_key.setdefault(row["attrs"]["data-key"], []).append(row)
    shared = {key: rows for key, rows in by_key.items() if len(rows) > 1}
    assert shared, "no key has a row in both the examples and the list"
    for key, rows in shared.items():
        assert len({name for row in rows for name, _, _ in radio_groups(row)}) == 1, key


def test_each_row_carries_the_file_sha_of_its_finding(tmp_path):
    parsed, _, record = _rendered(tmp_path)
    by_key = {f["key"]: f for f in _record_findings(record)}
    assert parsed.rows, "no rows rendered"
    for row in parsed.rows:
        assert row["attrs"].get("data-file-sha") == by_key[row["attrs"]["data-key"]]["file_sha"]


def test_the_report_loads_no_other_file(tmp_path):
    parsed, _, _ = _rendered(tmp_path)
    assert parsed.file_attrs == [], parsed.file_attrs
    assert parsed.styles >= 1 and parsed.scripts >= 1, (parsed.styles, parsed.scripts)


def test_blocks_sit_between_the_marker_pair_and_keep_the_report(tmp_path):
    _, report, _ = _rendered(tmp_path)
    text = report.read_text(encoding="utf-8")
    assert text.count(BEGIN) == 1 and text.count(END) == 1, (text.count(BEGIN), text.count(END))
    begin, end = text.index(BEGIN), text.index(END)
    inside = parse(text[begin + len(BEGIN):end])
    assert len(_type_sections(inside)) == len(findings_by_type()) and len(inside.roots) == 1, len(inside.sections)
    outside = text[:begin] + text[end:]
    assert "<h1>Architecture review</h1>" in outside and "tail of the report" in outside


def test_a_second_render_replaces_the_first(tmp_path):
    record = build_record(tmp_path)
    report = make_report(tmp_path)
    assert run_render(record, report).returncode == 0
    first_bytes = report.read_bytes()
    assert run_render(record, report).returncode == 0
    assert report.read_bytes() == first_bytes, "the second render did not replace the first"


def test_a_report_with_no_marker_pair_exits_1_and_does_not_change(tmp_path):
    report = make_report(tmp_path, pairs=0)
    before = report.read_bytes()
    assert run_render(build_record(tmp_path), report).returncode == 1
    assert report.read_bytes() == before, "the report changed"


def test_a_report_with_two_marker_pairs_exits_1_and_does_not_change(tmp_path):
    report = make_report(tmp_path, pairs=2)
    before = report.read_bytes()
    assert run_render(build_record(tmp_path), report).returncode == 1
    assert report.read_bytes() == before, "the report changed"


def test_render_writes_no_mark_into_the_record(tmp_path):
    record = build_record(tmp_path)
    before = record.read_bytes()
    assert run_render(record, make_report(tmp_path)).returncode == 0
    assert record.read_bytes() == before, "the render changed the record"
    assert all(f["mark"] is None for f in _record_findings(record)), "the render wrote a mark"


def test_the_fragment_holds_one_root_with_the_record_and_commit_marks(tmp_path):
    parsed, _, _ = _rendered(tmp_path)
    assert len(parsed.roots) == 1, len(parsed.roots)
    attrs = parsed.roots[0]["attrs"]
    assert attrs.get("data-record-commit") == COMMIT, attrs
    assert attrs.get("data-record") == "review-findings.json", attrs
    assert parsed.buttons >= 1, "the fragment holds no Copy button"
    assert len(parsed.textareas) == 1 and "hidden" in parsed.textareas[0], parsed.textareas
