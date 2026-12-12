"""Tests for the slice hours projection.

`data/index.json` carries one `slice_hours` entity for each slice report whose
Hours section holds a table row or a bullet of human hours or AI hours. The entity id is
`<slug>/<n>`, the same id as the slice entity. A figure that the report does
not give stays null, and a total of a kind is null when any row of it has no
figure. The viewer shows null as "not recorded".
"""
from __future__ import annotations

from pathlib import Path

import _tracker_port_support as support  # noqa: E402

import build_index  # noqa: E402
import slice_hours  # noqa: E402

init_repo = support.init_git_repo

N12_HOURS = """## Hours

| Kind | Hours | How it is counted |
|---|---|---|
| Human hours (Bjorn) | About 0.5 h for Stage 2 (Bjorn, 11 December 2026) | One figure for Stage 2. |
| AI hours, GREEN attempt 1 | About 0.4 (estimate) | The first report. |
| AI hours, fixes after the live runs | About 0.3 (estimate) | The second report. |
| AI hours, GREEN attempt 2 | About 1.0 (estimate) | The third report. |

| Stage 2 line | Hours | Note |
|---|---|---|
| Stage 2 aim | 5.1 | The slices. |
| Stage 2 human hours so far | About 0.5 h | Under the aim. |
"""


def write_report(repo: Path, slug: str, name: str, text: str) -> Path:
    path = repo / "docs" / "plans" / slug / "slice-reports" / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)
    return path


def report(hours: str) -> str:
    return f"# Slice report\n\n## Summary\n\nDone.\n\n{hours}"


def only(repo: Path) -> dict:
    found = slice_hours.collect(repo)
    assert len(found) == 1
    return found[0]


def test_rows_figures_and_totals_keep_human_and_ai_apart(tmp_path):
    write_report(tmp_path, "widget", "N12.md", report(N12_HOURS))
    entity = only(tmp_path)
    assert [row["hours"] for row in entity["human"]] == [0.5]
    assert [row["hours"] for row in entity["ai"]] == [0.4, 0.3, 1.0]
    assert entity["human_total"] == 0.5
    assert entity["ai_total"] == 1.7
    assert entity["human"][0]["kind"] == "Human hours (Bjorn)"
    assert entity["human"][0]["text"] == "About 0.5 h for Stage 2 (Bjorn, 11 December 2026)"


def test_a_cell_with_no_figure_gives_null_and_a_null_total(tmp_path):
    hours = (
        "## Hours\n\n| Kind | Hours | Note |\n|---|---|---|\n"
        "| Human hours (Bjorn) | Not yet given by Bjorn | None. |\n"
        "| AI hours, GREEN attempt 1 | About 0.4 (estimate) | One. |\n"
    )
    write_report(tmp_path, "widget", "N17.md", report(hours))
    entity = only(tmp_path)
    assert entity["human"][0]["hours"] is None
    assert entity["human_total"] is None
    assert entity["ai_total"] == 0.4


def test_one_ai_row_without_a_figure_makes_the_ai_total_null(tmp_path):
    hours = (
        "## Hours\n\n| Kind | Hours | Note |\n|---|---|---|\n"
        "| AI hours, GREEN attempt 1 | About 0.4 | One. |\n"
        "| AI hours, GREEN attempt 2 | Not counted | Two. |\n"
    )
    write_report(tmp_path, "widget", "N3.md", report(hours))
    entity = only(tmp_path)
    assert entity["ai_total"] is None
    assert entity["human"] == []
    assert entity["human_total"] is None


def test_no_report_gives_no_entity(tmp_path):
    (tmp_path / "docs" / "plans" / "widget").mkdir(parents=True)
    assert slice_hours.collect(tmp_path) == []


def test_no_hours_section_gives_no_entity(tmp_path):
    write_report(tmp_path, "widget", "N5.md", "# Slice report\n\n## Summary\n\nDone.\n")
    assert slice_hours.collect(tmp_path) == []


def test_a_bullet_only_hours_section_gives_the_figures(tmp_path):
    hours = (
        "## 6. Hours\n\n"
        "- Human hours of Bjorn: inside his stage 1 figure (about 6.0 hours, not split by slice).\n"
        "- Stage line. The human hours of stage 1 are about 6.0. The aim is 5.4 hours.\n"
        "- AI hours: about 1.2 hours for this attempt (estimate). It covers the reads.\n"
    )
    write_report(tmp_path, "widget", "N1.md", report(hours))
    entity = only(tmp_path)
    assert entity["human"] == [
        {
            "kind": "Human hours of Bjorn",
            "text": "inside his stage 1 figure (about 6.0 hours, not split by slice).",
            "hours": 6.0,
        }
    ]
    assert entity["ai"][0]["kind"] == "AI hours"
    assert entity["ai"][0]["hours"] == 1.2
    assert entity["human_total"] == 6.0
    assert entity["ai_total"] == 1.2


def test_a_bullet_with_no_figure_gives_null_and_a_bullet_with_no_colon_is_no_row(tmp_path):
    hours = "## Hours\n\n- Human hours: not given yet.\n- AI hours were about 2.0.\n"
    write_report(tmp_path, "widget", "N8.md", report(hours))
    entity = only(tmp_path)
    assert entity["human"][0]["hours"] is None
    assert entity["human_total"] is None
    assert entity["ai"] == []


def test_a_table_and_a_bullet_list_in_one_section_both_count(tmp_path):
    hours = (
        "## Hours\n\n| Kind | Hours | Note |\n|---|---|---|\n"
        "| AI hours, attempt 1 | About 0.5 | One. |\n\n- AI hours: about 0.25 for the report.\n"
    )
    write_report(tmp_path, "widget", "N9.md", report(hours))
    assert only(tmp_path)["ai_total"] == 0.75


def test_a_validate_report_is_not_read_as_the_slice(tmp_path):
    write_report(tmp_path, "widget", "N12-validate-1.md", report(N12_HOURS))
    assert slice_hours.collect(tmp_path) == []


def test_a_numbered_heading_matches_and_a_later_heading_ends_the_table(tmp_path):
    hours = (
        "## 6. Hours\n\n| Kind | Hours | Note |\n|---|---|---|\n"
        "| AI hours, GREEN attempt 1 | About 2.0 | One. |\n\n"
        "## 7. Notes\n\n| Kind | Hours | Note |\n|---|---|---|\n"
        "| AI hours, late row | About 9.0 | Not read. |\n"
    )
    write_report(tmp_path, "widget", "N4.md", report(hours))
    entity = only(tmp_path)
    assert [row["hours"] for row in entity["ai"]] == [2.0]


def test_a_stage_number_and_a_date_are_not_a_figure(tmp_path):
    hours = (
        "## Hours\n\n| Kind | Hours | Note |\n|---|---|---|\n"
        "| Human hours (Bjorn) | Stage 2 (11 December 2026) | Date only. |\n"
        "| AI hours, GREEN attempt 1 | Stage 3 about 0.6 | One. |\n"
    )
    write_report(tmp_path, "widget", "N6.md", report(hours))
    entity = only(tmp_path)
    assert entity["human"][0]["hours"] is None
    assert entity["ai"][0]["hours"] == 0.6


def test_a_stage_number_alone_gives_null(tmp_path):
    hours = (
        "## Hours\n\n| Kind | Hours | Note |\n|---|---|---|\n"
        "| Human hours (Bjorn) | Stage 2 | None. |\n"
    )
    write_report(tmp_path, "widget", "N7.md", report(hours))
    assert only(tmp_path)["human"][0]["hours"] is None


def test_entity_fields_and_id_equal_the_slice_id(tmp_path):
    init_repo(tmp_path)
    write_report(tmp_path, "widget", "N12.md", report(N12_HOURS))
    entity = only(tmp_path)
    assert set(entity) == {
        "id", "feature_slug", "n", "source_path", "human", "ai", "human_total", "ai_total",
    }
    assert entity["id"] == "widget/12"
    assert entity["feature_slug"] == "widget"
    assert entity["n"] == 12
    assert entity["source_path"] == "docs/plans/widget/slice-reports/N12.md"


def test_the_index_carries_the_slice_hours_entities(tmp_path):
    init_repo(tmp_path)
    write_report(tmp_path, "widget", "N12.md", report(N12_HOURS))
    index, _, _, failures = build_index.build_index(tmp_path, tmp_path / ".cobuilder-architect" / "self")
    assert failures == []
    assert [e["id"] for e in index["entities"]["slice_hours"]] == ["widget/12"]
    assert index["schema_version"] == "1.6"
