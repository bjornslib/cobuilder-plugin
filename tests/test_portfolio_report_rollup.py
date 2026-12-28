"""Slice 9: the report rolls up score and hours.

The report prints two lines. The score line gives the mean and the lowest score, the slice that holds
the lowest, and the number of unscored and escalated slices. The hours line gives two figures that stay
apart, and it reads "known for k of m closed slices". The `--json` entity holds the same figures in the
keys `score` and `hours` of `contracts.md`.

Readings that this file pins where the spec is silent:
- The score figures cover the counted slices that read validated, integrated, or merged (ADR-0055
  section 7, Score). A slice that reads in progress, planned, unknown, or cut gives no score, and
  neither does an uncounted slice.
- `unscored` counts the slices of that same group that hold no score. `escalated` counts the counted
  slices that carry the mark `escalated`.
- The m of "k of m closed slices" is the number of counted slices of that same group. The k is the
  number of them whose report holds an Hours section with figures.
- With no scored slice, `mean`, `lowest`, and `lowest_slice` are null.
- The fixture repo of `_portfolio_corpus.py` has three counted slices in that group: alpha/1 (0.9),
  beta/11 (0.8), and beta/12 (0.95). The slice alpha/8 is closed with the outcome escalated and reads in
  progress. The slices alpha/4 and alpha/5 are closed but delivered by another member, so they are
  not counted. The member delta has left.
"""
from __future__ import annotations

import json
import re

import pytest

import _portfolio_corpus as corpus
from _portfolio_corpus import PORTFOLIO

BASE_MEAN = (0.9 + 0.8 + 0.95) / 3

# slice id -> (human hours, ai hours). A report sits at docs/plans/<program>/slice-reports/s<n>.md.
REPORTS = {
    "alpha/1": (2.5, 0.5),
    "beta/11": (3.0, 0.75),
    "alpha/3": (7.0, 7.0),  # open slice: not closed
    "alpha/4": (100.0, 100.0),  # delivered by another member: not counted
    "delta/31": (50.0, 50.0),  # left member: not counted
}
HUMAN_SUM = 5.5
AI_SUM = 1.25


# ---- helpers ----


def _edit(tmp_path, name: str, change) -> None:
    path = tmp_path / "corpus" / name
    rows = json.loads(path.read_text(encoding="utf-8"))
    change(rows)
    path.write_text(json.dumps(rows), encoding="utf-8")


def _set_slice(tmp_path, slice_id: str, lifecycle: str | None = None, **envelope) -> None:
    def change(rows):
        row = next(r for r in rows if r["id"] == slice_id)
        if lifecycle is not None:
            row["lifecycle"] = lifecycle
        kept = {k: v for k, v in row["envelope"].items() if k in ("feature", "n", "title")}
        row["envelope"] = {**kept, **envelope}

    _edit(tmp_path, "slices.json", change)


def _write_report(repo, slice_id: str, human: float, ai: float) -> None:
    program, number = slice_id.split("/")
    folder = repo / "docs" / "plans" / program / "slice-reports"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"s{number}.md").write_text(
        f"# Slice {number}\n\n## Hours\n\n| Kind | Hours |\n|---|---|\n"
        f"| Human hours | {human} |\n| AI hours | {ai} |\n\n## Notes\n\nNone.\n",
        encoding="utf-8",
    )


def _repo(tmp_path, reports=REPORTS):
    repo = corpus.make_portfolio_repo(tmp_path)
    for slice_id, (human, ai) in reports.items():
        _write_report(repo, slice_id, human, ai)
    return repo


def _entity(repo) -> dict:
    result = corpus.run_report(repo, PORTFOLIO, "--json")
    assert result.returncode == 0, f"--json exit {result.returncode}: {result.stderr}{result.stdout}"
    return json.loads(result.stdout)


def _text(repo) -> str:
    result = corpus.run_report(repo, PORTFOLIO)
    assert result.returncode == 0, f"report exit {result.returncode}: {result.stderr}{result.stdout}"
    return result.stdout


def _figures(entity: dict, key: str) -> dict:
    assert isinstance(entity.get(key), dict), f"the entity holds no {key!r}: keys {sorted(entity)}"
    return entity[key]


def _score_line(text: str) -> str:
    lines = [line for line in text.splitlines() if re.search(r"\blowest\b", line, re.IGNORECASE)]
    assert len(lines) == 1, f"expected one score line with 'lowest', found {len(lines)}:\n{text}"
    return lines[0]


def _hours_line(text: str) -> str:
    lines = [line for line in text.splitlines() if re.search(r"\bknown for\b", line)]
    assert len(lines) == 1, f"expected one hours line with 'known for', found {len(lines)}:\n{text}"
    return lines[0]


def _count_of(line: str, word: str) -> int | None:
    """The number that sits beside `word`, before it ('2 unscored') or after it ('unscored: 2')."""
    before = re.search(rf"(\d+)\s+{word}\b", line, re.IGNORECASE)
    after = re.search(rf"\b{word}\b\W{{0,3}}(\d+)", line, re.IGNORECASE)
    found = before or after
    return int(found.group(1)) if found else None


@pytest.fixture(scope="module")
def base(tmp_path_factory):
    repo = _repo(tmp_path_factory.mktemp("rollup"))
    return {"entity": _entity(repo), "text": _text(repo)}


# ---- the entity: score ----


def test_json_holds_the_score_key_with_the_contract_keys(base):
    score = _figures(base["entity"], "score")
    assert set(score) == {"mean", "lowest", "lowest_slice", "unscored", "escalated"}, sorted(score)


def test_score_mean_covers_the_scored_closed_slices(base):
    assert _figures(base["entity"], "score")["mean"] == pytest.approx(BASE_MEAN, abs=0.005)


def test_score_lowest_and_the_slice_that_holds_it(base):
    score = _figures(base["entity"], "score")
    assert score["lowest"] == pytest.approx(0.8)
    assert score["lowest_slice"] == "beta/11"


def test_score_counts_an_escalated_slice(base):
    assert _figures(base["entity"], "score")["escalated"] == 1


def test_score_counts_no_unscored_slice_when_each_closed_slice_has_a_score(base):
    assert _figures(base["entity"], "score")["unscored"] == 0


def test_an_uncounted_closed_slice_adds_no_score(base):
    """alpha/5 holds 0.7 and is delivered by another member. If it counted, the lowest would be 0.7."""
    assert _figures(base["entity"], "score")["lowest"] != pytest.approx(0.7)


def test_a_slice_with_no_score_counts_as_unscored_and_leaves_the_mean(tmp_path):
    repo = _repo(tmp_path)
    _set_slice(tmp_path, "alpha/1", "closed")
    score = _figures(_entity(repo), "score")
    assert score["unscored"] == 1
    assert score["mean"] == pytest.approx((0.8 + 0.95) / 2, abs=0.005)
    assert score["lowest"] == pytest.approx(0.8)
    assert score["lowest_slice"] == "beta/11"


def test_the_lowest_slice_follows_the_lowest_score(tmp_path):
    repo = _repo(tmp_path)
    _set_slice(tmp_path, "alpha/1", "closed", score=0.55)
    score = _figures(_entity(repo), "score")
    assert score["lowest"] == pytest.approx(0.55)
    assert score["lowest_slice"] == "alpha/1"
    assert score["mean"] == pytest.approx((0.55 + 0.8 + 0.95) / 3, abs=0.005)


def test_an_escalated_slice_and_an_open_slice_add_no_score(tmp_path):
    repo = _repo(tmp_path)
    _set_slice(tmp_path, "alpha/8", "closed", outcome="escalated", reason="did not pass", score=0.1)
    _set_slice(tmp_path, "alpha/2", "in_progress", score=0.2)
    score = _figures(_entity(repo), "score")
    assert score["lowest"] == pytest.approx(0.8)
    assert score["mean"] == pytest.approx(BASE_MEAN, abs=0.005)
    assert score["unscored"] == 0
    assert score["escalated"] == 1


def test_escalated_counts_every_slice_with_the_mark(tmp_path):
    repo = _repo(tmp_path)
    _set_slice(tmp_path, "beta/13", "closed", outcome="escalated", reason="did not pass")
    assert _figures(_entity(repo), "score")["escalated"] == 2


def test_with_no_scored_slice_the_figures_are_null(tmp_path):
    repo = _repo(tmp_path)
    for slice_id in ("alpha/1", "beta/11", "beta/12"):
        _set_slice(tmp_path, slice_id, "closed")
    score = _figures(_entity(repo), "score")
    assert score["mean"] is None
    assert score["lowest"] is None
    assert score["lowest_slice"] is None
    assert score["unscored"] == 3


# ---- the entity: hours ----


def test_json_holds_the_hours_key_with_the_contract_keys(base):
    hours = _figures(base["entity"], "hours")
    assert set(hours) == {"human", "ai", "known", "closed"}, sorted(hours)


def test_hours_sum_each_kind_apart(base):
    hours = _figures(base["entity"], "hours")
    assert hours["human"] == pytest.approx(HUMAN_SUM)
    assert hours["ai"] == pytest.approx(AI_SUM)


def test_hours_never_add_the_two_kinds(base):
    hours = _figures(base["entity"], "hours")
    assert hours["human"] != pytest.approx(HUMAN_SUM + AI_SUM)
    assert hours["ai"] != pytest.approx(HUMAN_SUM + AI_SUM)


def test_hours_count_the_closed_slices_and_the_known_ones(base):
    hours = _figures(base["entity"], "hours")
    assert hours["closed"] == 3
    assert hours["known"] == 2


def test_a_report_of_an_open_or_uncounted_slice_adds_no_hours(base):
    """The reports of alpha/3 (open), alpha/4 (delivered elsewhere), and delta/31 (left) hold large figures."""
    hours = _figures(base["entity"], "hours")
    assert hours["human"] < 10
    assert hours["ai"] < 10


def test_a_closed_slice_with_no_report_is_unknown_and_not_zero(tmp_path):
    repo = _repo(tmp_path, {"alpha/1": (2.5, 0.5)})
    hours = _figures(_entity(repo), "hours")
    assert hours["known"] == 1
    assert hours["closed"] == 3
    assert hours["human"] == pytest.approx(2.5)
    assert hours["ai"] == pytest.approx(0.5)


def test_with_no_report_known_is_zero_and_no_figure_is_estimated(tmp_path):
    repo = _repo(tmp_path, {})
    hours = _figures(_entity(repo), "hours")
    assert hours["known"] == 0
    assert hours["closed"] == 3
    assert hours["human"] in (None, 0)
    assert hours["ai"] in (None, 0)


# ---- the text report ----


def test_report_prints_one_score_line(base):
    _score_line(base["text"])


def test_score_line_gives_the_mean(base):
    line = _score_line(base["text"])
    assert re.search(r"0\.88", line), line


def test_score_line_gives_the_lowest_score_and_its_slice(base):
    line = _score_line(base["text"])
    assert re.search(r"0\.80?(?!\d)", line), line
    assert "beta/11" in line, line


def test_score_line_gives_the_unscored_count(base):
    line = _score_line(base["text"])
    assert _count_of(line, "unscored") == 0, line


def test_score_line_gives_the_escalated_count(base):
    line = _score_line(base["text"])
    assert _count_of(line, "escalated") == 1, line


def test_score_line_counts_an_unscored_slice(tmp_path):
    repo = _repo(tmp_path)
    _set_slice(tmp_path, "alpha/1", "closed")
    line = _score_line(_text(repo))
    assert _count_of(line, "unscored") == 1, line


def test_report_prints_one_hours_line(base):
    _hours_line(base["text"])


def test_hours_line_reads_known_for_k_of_m_closed_slices(base):
    line = _hours_line(base["text"])
    assert "known for 2 of 3 closed slices" in line, line


def test_hours_line_reads_known_for_zero_when_no_report_exists(tmp_path):
    repo = _repo(tmp_path, {})
    line = _hours_line(_text(repo))
    assert "known for 0 of 3 closed slices" in line, line


def test_hours_line_gives_the_two_figures_and_no_sum(base):
    line = _hours_line(base["text"])
    assert re.search(r"human", line, re.IGNORECASE), line
    assert re.search(r"\bAI\b", line), line
    assert re.search(r"(?<![\d.])5\.5(?![\d])", line), line
    assert re.search(r"(?<![\d.])1\.25(?![\d])", line), line
    assert "6.75" not in line, line


def test_the_score_line_and_the_hours_line_are_two_lines(base):
    text = base["text"]
    score, hours = _score_line(text), _hours_line(text)
    assert score != hours
    assert "known for" not in score
    assert not re.search(r"\blowest\b", hours, re.IGNORECASE)
