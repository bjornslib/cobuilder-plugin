"""Slice 8: table drift shows as a line and changes no count.

A State cell of a plan table maps to done, in progress, planned, or cut. When the word differs from
the state that the fold derives from the tracker, the report shows one drift line with one repair
command. A drift line changes no count. The fixture is the repo of `_portfolio_corpus.py`.

Readings that this file pins where the spec is silent:
- `table_says` is the word of the cell, and `derived` is the slice state of the fold.
- With no tracker evidence (the files adapter or no adapter) a cell has nothing to disagree with,
  so it gives no drift line.
- A slice that the report does not count (a left member, or an epic delivered by another member)
  gives no drift line.
"""
from __future__ import annotations

import json
import shlex
import subprocess

import pytest

import _portfolio_corpus as corpus
from _portfolio_corpus import PORTFOLIO, REPO_ROOT

PLANS = "docs/plans"
DRIFT_MARK = "table drift"
WORD_OF_STATE = {
    "validated": "done", "integrated": "done", "merged": "done",
    "in progress": "in progress", "planned": "planned", "cut": "cut", "unknown": "",
}


# ---- helpers ----


def _rewrite_cells(repo, cell_of) -> None:
    """Set the State cell of each slice row. `cell_of(program, n, old)` gives the new cell text."""
    for program in corpus.PLANS:
        path = repo / PLANS / program / "04-slices.md"
        lines = []
        for line in path.read_text(encoding="utf-8").splitlines():
            cells = line.split("|")
            if len(cells) == 8 and cells[1].strip().isdigit():
                cells[6] = f" {cell_of(program, int(cells[1]), cells[6].strip())} "
                line = "|".join(cells)
            lines.append(line)
        path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def _set_cell(repo, program: str, n: int, cell: str) -> None:
    _rewrite_cells(repo, lambda p, k, old: cell if (p, k) == (program, n) else old)


def _blank_all(repo) -> None:
    _rewrite_cells(repo, lambda p, k, old: "")


def _entity(repo) -> dict:
    result = corpus.run_report(repo, PORTFOLIO, "--json")
    assert result.returncode == 0, f"--json exit {result.returncode}: {result.stderr}{result.stdout}"
    return json.loads(result.stdout)


def _agree_all(repo) -> None:
    """Write the cell that agrees with the fold into every counted slice. Uncounted slices get a blank cell."""
    _blank_all(repo)
    derived = {row["id"]: row["state"] for row in _entity(repo)["slices"]}
    _rewrite_cells(repo, lambda p, k, old: WORD_OF_STATE[derived[f"{p}/{k}"]] if f"{p}/{k}" in derived else "")


def _drift(entity: dict) -> list[dict]:
    return list(entity.get("drift", []))


def _lines_of(entity: dict, slice_id: str) -> list[dict]:
    return [line for line in _drift(entity) if line.get("id") == slice_id]


def _marks_of(entity: dict, slice_id: str) -> list[str]:
    return next(row for row in entity["slices"] if row["id"] == slice_id)["marks"]


def _counts(entity: dict) -> dict:
    """Everything that counts: the totals, the member counts, and each slice and epic with its state.

    The mark `table drift` shows a drift line on its slice row. It is no count, so the slice marks leave it out.
    """
    return {
        "totals": entity["totals"],
        "members": entity["members"],
        "slices": [
            (r["id"], r["state"], [m for m in r["marks"] if m != DRIFT_MARK], r["evidence"]) for r in entity["slices"]
        ],
        "epics": [(r["id"], r["state"], r["board_state"], r["marks"], r["evidence"], r["slices"]) for r in entity["epics"]],
    }


def _repo(tmp_path):
    tmp_path.mkdir(parents=True, exist_ok=True)
    return corpus.make_portfolio_repo(tmp_path)


def _agreeing_repo(tmp_path):
    repo = _repo(tmp_path)
    _agree_all(repo)
    return repo


def _use_files_adapter(repo) -> None:
    (repo / ".cobuilder" / "tracker.yaml").write_text(f"adapter: files\nplans_dir: {PLANS}\n", encoding="utf-8")


def _use_no_adapter(repo) -> None:
    (repo / ".cobuilder" / "tracker.yaml").unlink()


# ---- the fake adapter: one line for one disagreeing cell ----


def test_cells_that_agree_with_the_tracker_give_no_drift_line(tmp_path):
    entity = _entity(_agreeing_repo(tmp_path))
    assert _drift(entity) == [], f"cells that agree gave drift lines: {entity.get('drift')}"


def test_a_planned_cell_on_a_closed_slice_gives_one_drift_line(tmp_path):
    repo = _agreeing_repo(tmp_path)
    _set_cell(repo, "alpha", 1, "planned")
    entity = _entity(repo)
    assert len(_drift(entity)) == 1, f"expected one drift line, got {entity.get('drift')}"
    line = _lines_of(entity, "alpha/1")[0]
    assert line["table_says"] == "planned", line
    assert line["derived"] == "validated", line


def test_the_drift_line_names_the_regenerate_repair_of_its_program(tmp_path):
    repo = _agreeing_repo(tmp_path)
    _set_cell(repo, "alpha", 1, "planned")
    line = _lines_of(_entity(repo), "alpha/1")[0]
    assert "tracker.py regenerate-status-files alpha --plans-dir docs/plans" in line["repair"], line


def test_the_repair_names_the_program_of_the_slice(tmp_path):
    repo = _agreeing_repo(tmp_path)
    _set_cell(repo, "beta", 11, "planned")
    line = _lines_of(_entity(repo), "beta/11")[0]
    assert "tracker.py regenerate-status-files beta --plans-dir docs/plans" in line["repair"], line


@pytest.mark.parametrize(
    "program, n, cell, derived",
    [
        ("alpha", 3, "done", "planned"),
        ("alpha", 2, "done", "in progress"),
        ("alpha", 1, "in progress", "validated"),
        ("alpha", 1, "cut", "validated"),
        ("alpha", 3, "cut", "planned"),
        ("alpha", 7, "planned", "cut"),
        ("alpha", 8, "done", "in progress"),
        ("omega", 41, "planned", "cut"),
    ],
)
def test_a_cell_that_differs_from_the_derived_state_gives_one_line(tmp_path, program, n, cell, derived):
    repo = _agreeing_repo(tmp_path)
    _set_cell(repo, program, n, cell)
    entity = _entity(repo)
    slice_id = f"{program}/{n}"
    assert len(_drift(entity)) == 1, f"expected one drift line, got {entity.get('drift')}"
    line = _lines_of(entity, slice_id)[0]
    assert line["table_says"] == cell, line
    assert line["derived"] == derived, line
    assert line["repair"], line


def test_the_old_pending_cell_on_a_closed_slice_drifts(tmp_path):
    entity = _entity(_repo(tmp_path))
    lines = _lines_of(entity, "alpha/1")
    assert len(lines) == 1, f"alpha/1 is closed and its cell reads pending: {entity.get('drift')}"
    assert lines[0]["derived"] == "validated", lines[0]


def test_a_pending_cell_on_a_cut_slice_drifts(tmp_path):
    entity = _entity(_repo(tmp_path))
    for slice_id in ("omega/41", "omega/42", "omega/43"):
        lines = _lines_of(entity, slice_id)
        assert len(lines) == 1, f"{slice_id} is cut and its cell reads pending: {entity.get('drift')}"
        assert lines[0]["derived"] == "cut", lines[0]


def test_a_blank_cell_gives_no_drift_line(tmp_path):
    repo = _repo(tmp_path)
    _blank_all(repo)
    assert _drift(_entity(repo)) == []


def test_a_slice_that_the_report_does_not_count_gives_no_drift_line(tmp_path):
    repo = _agreeing_repo(tmp_path)
    _set_cell(repo, "alpha", 4, "planned")  # closed, in an epic that gamma delivers
    _set_cell(repo, "delta", 31, "planned")  # closed, in a left member
    entity = _entity(repo)
    assert _drift(entity) == [], f"an uncounted slice gave a drift line: {entity.get('drift')}"


def test_two_cells_that_disagree_give_two_lines(tmp_path):
    repo = _agreeing_repo(tmp_path)
    _set_cell(repo, "alpha", 1, "planned")
    _set_cell(repo, "beta", 12, "in progress")
    entity = _entity(repo)
    assert sorted(line["id"] for line in _drift(entity)) == ["alpha/1", "beta/12"], entity.get("drift")


def test_exactly_three_cells_that_disagree_give_exactly_three_lines_and_three_marked_rows(tmp_path):
    repo = _agreeing_repo(tmp_path)
    _set_cell(repo, "alpha", 1, "planned")
    _set_cell(repo, "alpha", 3, "done")
    _set_cell(repo, "beta", 12, "in progress")
    entity = _entity(repo)
    assert sorted(line["id"] for line in _drift(entity)) == ["alpha/1", "alpha/3", "beta/12"], entity.get("drift")
    marked = sorted(row["id"] for row in entity["slices"] if DRIFT_MARK in row["marks"])
    assert marked == ["alpha/1", "alpha/3", "beta/12"], f"rows with the mark: {marked}"


# ---- the mark `table drift` ----


def test_a_slice_whose_cell_disagrees_carries_the_mark_table_drift(tmp_path):
    repo = _agreeing_repo(tmp_path)
    _set_cell(repo, "alpha", 1, "planned")
    entity = _entity(repo)
    assert DRIFT_MARK in _marks_of(entity, "alpha/1"), f"marks of alpha/1: {_marks_of(entity, 'alpha/1')}"


def test_a_slice_whose_cell_agrees_has_no_table_drift_mark(tmp_path):
    repo = _agreeing_repo(tmp_path)
    _set_cell(repo, "alpha", 1, "planned")
    entity = _entity(repo)
    assert DRIFT_MARK not in _marks_of(entity, "alpha/2"), f"marks of alpha/2: {_marks_of(entity, 'alpha/2')}"
    assert DRIFT_MARK not in _marks_of(entity, "beta/11"), f"marks of beta/11: {_marks_of(entity, 'beta/11')}"


def test_no_slice_carries_the_mark_when_every_cell_agrees(tmp_path):
    entity = _entity(_agreeing_repo(tmp_path))
    marked = [row["id"] for row in entity["slices"] if DRIFT_MARK in row["marks"]]
    assert marked == [], f"rows with the mark: {marked}"


def test_a_blank_cell_gives_no_table_drift_mark(tmp_path):
    repo = _repo(tmp_path)
    _blank_all(repo)
    marked = [row["id"] for row in _entity(repo)["slices"] if DRIFT_MARK in row["marks"]]
    assert marked == [], f"rows with the mark: {marked}"


@pytest.mark.parametrize("use_adapter", [_use_files_adapter, _use_no_adapter], ids=["files adapter", "no adapter"])
def test_with_no_tracker_evidence_no_slice_carries_the_mark(tmp_path, use_adapter):
    repo = _repo(tmp_path)
    use_adapter(repo)
    marked = [row["id"] for row in _entity(repo)["slices"] if DRIFT_MARK in row["marks"]]
    assert marked == [], f"rows with the mark: {marked}"


def test_the_mark_changes_no_count(tmp_path):
    repo = _agreeing_repo(tmp_path / "with")
    _set_cell(repo, "alpha", 1, "planned")
    with_cell = _entity(repo)
    assert DRIFT_MARK in _marks_of(with_cell, "alpha/1"), "no mark shows, so the counts check proves nothing"
    removed = _agreeing_repo(tmp_path / "without")
    without_cell = _entity(removed)
    assert with_cell["totals"] == without_cell["totals"]
    assert with_cell["members"] == without_cell["members"]
    assert [(r["id"], r["state"]) for r in with_cell["slices"]] == [(r["id"], r["state"]) for r in without_cell["slices"]]


# ---- the repair command ----


def _run_repair(repo, repair: str) -> None:
    """Run the repair command of a drift line. `tracker.py` is the script of the repo under test."""
    words = shlex.split(repair)
    start = next(i for i, word in enumerate(words) if word.endswith("tracker.py"))
    result = subprocess.run(
        ["uv", "run", str(REPO_ROOT / "shared" / "tracker.py"), *words[start + 1:]],
        cwd=repo, capture_output=True, text=True, timeout=180, check=False,
    )
    assert result.returncode == 0, f"repair `{repair}` exit {result.returncode}: {result.stderr}{result.stdout}"


def test_the_repair_command_ends_the_drift_line_of_a_table_that_is_behind(tmp_path):
    repo = _repo(tmp_path)
    before = _entity(repo)
    lines = _lines_of(before, "beta/11")
    assert len(lines) == 1, f"beta/11 is closed and its cell reads pending: {before.get('drift')}"
    _run_repair(repo, lines[0]["repair"])
    after = _entity(repo)
    leftover = [line for line in _drift(after) if line["id"].startswith("beta/")]
    assert leftover == [], f"the repair left drift lines: {leftover}"


def test_the_repair_command_leaves_the_cells_that_agree_in_agreement(tmp_path):
    repo = _repo(tmp_path)
    lines = _lines_of(_entity(repo), "alpha/1")
    assert lines, "alpha/1 gave no drift line"
    _run_repair(repo, lines[0]["repair"])
    after = _entity(repo)
    for slice_id in ("alpha/1", "alpha/3", "alpha/7"):  # closed, open, and skipped
        assert _lines_of(after, slice_id) == [], f"{slice_id} still drifts after the repair: {after.get('drift')}"


# ---- the text report ----


def test_the_text_report_shows_one_line_with_the_repair_command(tmp_path):
    repo = _agreeing_repo(tmp_path)
    _set_cell(repo, "alpha", 1, "planned")
    result = corpus.run_report(repo, PORTFOLIO)
    assert result.returncode == 0, f"exit {result.returncode}: {result.stderr}"
    shown = [line for line in result.stdout.splitlines() if "alpha/1" in line]
    assert len(shown) == 1, f"expected one line for alpha/1:\n{result.stdout}"
    assert "tracker.py regenerate-status-files alpha --plans-dir docs/plans" in shown[0], shown[0]


def test_the_text_report_shows_no_drift_line_when_the_cells_agree(tmp_path):
    text = corpus.run_report(_agreeing_repo(tmp_path), PORTFOLIO).stdout
    assert "regenerate-status-files" not in text, text


# ---- a drift line changes no count ----


def test_the_fake_adapter_counts_equal_the_counts_with_the_cell_removed(tmp_path):
    repo = _agreeing_repo(tmp_path / "with")
    _set_cell(repo, "alpha", 1, "planned")
    with_cell = _entity(repo)
    assert _lines_of(with_cell, "alpha/1"), "no drift line shows, so the counts check proves nothing"
    removed = _agreeing_repo(tmp_path / "without")
    _set_cell(removed, "alpha", 1, "")
    without_cell = _entity(removed)
    assert _drift(without_cell) == []
    assert _counts(with_cell) == _counts(without_cell)


def test_the_fake_adapter_counts_equal_the_counts_with_every_cell_removed(tmp_path):
    drifting = _repo(tmp_path / "with")
    with_cells = _entity(drifting)
    assert len(_drift(with_cells)) >= 5, f"the corpus cells disagree widely, got {with_cells.get('drift')}"
    blank = _repo(tmp_path / "without")
    _blank_all(blank)
    assert _counts(with_cells) == _counts(_entity(blank))


# ---- the files adapter and no adapter ----


@pytest.mark.parametrize("use_adapter", [_use_files_adapter, _use_no_adapter], ids=["files adapter", "no adapter"])
def test_with_no_tracker_evidence_the_counts_equal_the_counts_with_every_cell_removed(tmp_path, use_adapter):
    with_cells = _repo(tmp_path / "with")
    use_adapter(with_cells)
    without_cells = _repo(tmp_path / "without")
    use_adapter(without_cells)
    _blank_all(without_cells)
    first, second = _entity(with_cells), _entity(without_cells)
    assert first["evidence"]["tracker"] == "none"
    assert _counts(first) == _counts(second)


@pytest.mark.parametrize("use_adapter", [_use_files_adapter, _use_no_adapter], ids=["files adapter", "no adapter"])
def test_with_no_tracker_evidence_one_cell_changes_no_count(tmp_path, use_adapter):
    with_cell = _repo(tmp_path / "with")
    use_adapter(with_cell)
    _set_cell(with_cell, "alpha", 1, "planned")
    without_cell = _repo(tmp_path / "without")
    use_adapter(without_cell)
    _set_cell(without_cell, "alpha", 1, "")
    assert _counts(_entity(with_cell)) == _counts(_entity(without_cell))


@pytest.mark.parametrize("use_adapter", [_use_files_adapter, _use_no_adapter], ids=["files adapter", "no adapter"])
def test_with_no_tracker_evidence_a_cell_has_nothing_to_disagree_with(tmp_path, use_adapter):
    repo = _repo(tmp_path)
    use_adapter(repo)
    entity = _entity(repo)
    assert _drift(entity) == [], f"a cell drifted from no evidence: {entity.get('drift')}"
    assert "regenerate-status-files" not in corpus.run_report(repo, PORTFOLIO).stdout
