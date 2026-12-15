"""Slice 4: the portfolio report counts each epic and slice once from the tracker.

The fixture holds five members and a fake tracker. The expected counts are literal tables.
The plan tables carry State cells that disagree with the tracker, and no count follows them.
"""
from __future__ import annotations

import json
import re

import pytest

import _portfolio_corpus as corpus
from _portfolio_corpus import PORTFOLIO, SLICE_STATES

COUNTED_MEMBERS = ["alpha", "beta", "gamma", "omega"]

# member -> counts of its slices, with the states that hold none left out
MEMBER_COUNTS = {
    "alpha": {"validated": 1, "in progress": 2, "planned": 1, "unknown": 1, "cut": 1},
    "beta": {"validated": 2, "planned": 2},
    "gamma": {"planned": 2},
    "delta": {},
    "omega": {"cut": 3},
}

# slice id -> (state, epic)
SLICE_ROWS = {
    "alpha/1": ("validated", "alpha/E1"),
    "alpha/2": ("in progress", "alpha/E1"),
    "alpha/3": ("planned", "alpha/E1"),
    "alpha/6": ("unknown", "alpha/E3"),
    "alpha/7": ("cut", "alpha/E3"),
    "alpha/8": ("in progress", "alpha/E3"),
    "beta/11": ("validated", "beta/E1"),
    "beta/12": ("validated", "beta/E1"),
    "beta/13": ("planned", "beta/E2"),
    "beta/14": ("planned", "beta/E2"),
    "gamma/21": ("planned", "gamma/E1"),
    "gamma/22": ("planned", "gamma/E1"),
    "omega/41": ("cut", "omega/E1"),
    "omega/42": ("cut", "omega/E1"),
    "omega/43": ("cut", "omega/E1"),
}

EPIC_ROWS = {
    "alpha/E1": ("alpha", "in progress", {"validated": 1, "in progress": 1, "planned": 1}),
    "alpha/E3": ("alpha", "in progress", {"unknown": 1, "cut": 1, "in progress": 1}),
    "beta/E1": ("beta", "validated", {"validated": 2}),
    "beta/E2": ("beta", "planned", {"planned": 2}),
    "gamma/E1": ("gamma", "planned", {"planned": 2}),
    "omega/E1": ("omega", "cut", {"cut": 3}),
}

SLICE_TOTALS = {"validated": 3, "in progress": 2, "planned": 5, "unknown": 1, "cut": 4}
EPIC_TOTALS = {"validated": 1, "in progress": 2, "planned": 2, "unknown": 0, "cut": 1}

# Slices that the plans name and the report must not count: epic alpha/E2 and the left member delta.
UNCOUNTED_SLICES = {"alpha/4", "alpha/5", "delta/31", "delta/32"}
UNCOUNTED_EPICS = {"alpha/E2", "delta/E1"}


def _full(counts: dict[str, int]) -> dict[str, int]:
    return {state: counts.get(state, 0) for state in SLICE_STATES}


def _tree(repo) -> dict[str, bytes]:
    return {
        str(p.relative_to(repo)): p.read_bytes()
        for p in sorted(repo.rglob("*"))
        if p.is_file() and ".git" not in p.relative_to(repo).parts
    }


@pytest.fixture(scope="module")
def run(tmp_path_factory):
    repo = corpus.make_portfolio_repo(tmp_path_factory.mktemp("portfolio"))
    before = _tree(repo)
    text = corpus.run_report(repo, PORTFOLIO)
    as_json = corpus.run_report(repo, PORTFOLIO, "--json")
    return {"repo": repo, "text": text, "json": as_json, "unchanged": _tree(repo) == before}


def _entity_of(run):
    result = run["json"]
    assert result.returncode == 0, f"--json exit {result.returncode}: {result.stderr}{result.stdout}"
    return json.loads(result.stdout)


def _text_of(run):
    result = run["text"]
    assert result.returncode == 0, f"report exit {result.returncode}: {result.stderr}{result.stdout}"
    return result.stdout


def _row_name(line: str) -> str:
    cleaned = re.sub(r"^[\s|*`>#-]+", "", line)
    parts = re.split(r"[\s|`*]+", cleaned, maxsplit=1)
    return parts[0]


def _headline(text: str) -> str:
    lines = [line for line in text.splitlines() if re.search(r"\d+ of \d+ slices", line)]
    assert len(lines) == 1, f"expected one headline line, found {len(lines)}:\n{text}"
    return lines[0]


# ---- the text report ----


def test_report_prints_the_headline_with_the_total_outside_cut(run):
    text = _text_of(run)
    headline = _headline(text)
    assert re.search(r"\b0 of 11 slices", headline), headline


@pytest.mark.parametrize("state", ["validated", "in progress", "planned", "unknown", "cut"])
def test_headline_counts_each_state_once(run, state):
    text = _text_of(run)
    headline = _headline(text)
    expected = SLICE_TOTALS[state]
    assert re.search(rf"\b{expected} {state}\b", headline), f"{expected} {state} not in: {headline}"


def test_headline_counts_cut_slices_outside_the_total(run):
    text = _text_of(run)
    headline = _headline(text)
    assert "outside the total" in headline, headline


def test_report_prints_one_row_for_each_counted_member(run):
    text = _text_of(run)
    names = [_row_name(line) for line in text.splitlines()]
    for member in COUNTED_MEMBERS:
        assert names.count(member) == 1, f"{member} row count {names.count(member)}:\n{text}"


def test_left_member_prints_under_a_left_heading(run):
    text = _text_of(run)
    lines = text.splitlines()
    headings = [i for i, line in enumerate(lines) if re.sub(r"^[\s#*|-]+", "", line).lower().startswith("left")]
    rows = [i for i, line in enumerate(lines) if _row_name(line) == "delta"]
    assert headings, f"no Left heading:\n{text}"
    assert len(rows) == 1, f"delta row count {len(rows)}:\n{text}"
    assert rows[0] > headings[0], f"delta row sits above the Left heading:\n{text}"


# ---- the report writes nothing ----


def test_report_writes_no_file(run):
    assert run["text"].returncode == 0, run["text"].stderr
    assert run["unchanged"], "the report changed a file of the repo"


# ---- the --json entity ----


def test_json_names_the_portfolio_and_reads_ok(run):
    entity = _entity_of(run)
    assert entity["name"] == PORTFOLIO
    assert entity["title"] == "Demo proof of value"
    assert entity["outcome"] == "Every counted slice is validated"
    assert entity["status"] == "ok"


def test_json_evidence_names_a_readable_tracker(run):
    entity = _entity_of(run)
    evidence = entity["evidence"]
    assert evidence["tracker"] == "ok"
    assert evidence["reason"] is None
    assert evidence["merged_pull_requests"] is None


def test_json_holds_only_the_keys_that_slice_4_fills(run):
    entity = _entity_of(run)
    keys = set(entity)
    assert {"id", "name", "title", "outcome", "status", "evidence", "members", "slices", "epics", "totals"} <= keys
    later = {"score", "hours", "drift", "unmatched_pull_requests"}
    assert not (keys & later), f"keys of later slices: {sorted(keys & later)}"
    contract = {
        "id", "name", "title", "outcome", "status", "reason", "evidence", "members", "slices", "epics",
        "totals", "score", "hours", "drift", "unmatched_pull_requests", "warnings",
    }
    assert keys <= contract, f"keys outside contracts.md: {sorted(keys - contract)}"


def test_json_lists_the_members_in_file_order(run):
    entity = _entity_of(run)
    assert [row["program"] for row in entity["members"]] == ["alpha", "beta", "gamma", "delta", "omega"]


@pytest.mark.parametrize("program", list(MEMBER_COUNTS))
def test_json_member_holds_a_count_for_each_of_the_seven_states(run, program):
    entity = _entity_of(run)
    row = next(m for m in entity["members"] if m["program"] == program)
    assert row["slices"] == _full(MEMBER_COUNTS[program])


def test_json_member_rows_hold_the_member_keys(run):
    entity = _entity_of(run)
    for row in entity["members"]:
        assert {"program", "stage", "stage_source", "left", "counts_as", "slices"} <= set(row), row


def test_json_left_member_carries_its_date_and_reason(run):
    entity = _entity_of(run)
    delta = next(m for m in entity["members"] if m["program"] == "delta")
    assert delta["left"] == {"date": "2026-11-30", "reason": "Cut from the build"}
    assert next(m for m in entity["members"] if m["program"] == "alpha")["left"] is None


def test_json_delivering_member_names_the_epic_it_delivers(run):
    entity = _entity_of(run)
    gamma = next(m for m in entity["members"] if m["program"] == "gamma")
    assert gamma["counts_as"] == "alpha/E2"


def test_json_superseded_member_reads_its_stage(run):
    entity = _entity_of(run)
    omega = next(m for m in entity["members"] if m["program"] == "omega")
    assert omega["stage"] == "superseded"


def test_json_slice_rows_hold_one_row_for_each_counted_slice(run):
    entity = _entity_of(run)
    ids = [row["id"] for row in entity["slices"]]
    assert sorted(ids) == sorted(SLICE_ROWS), f"slice ids: {sorted(ids)}"
    assert len(ids) == len(set(ids)), "a slice counts twice"


@pytest.mark.parametrize("slice_id", sorted(SLICE_ROWS))
def test_json_slice_reads_the_state_of_its_tracker_record(run, slice_id):
    entity = _entity_of(run)
    row = next(r for r in entity["slices"] if r["id"] == slice_id)
    state, epic = SLICE_ROWS[slice_id]
    assert row["state"] == state
    assert row["epic"] == epic
    assert row["member"] == slice_id.split("/")[0]
    assert row["n"] == int(slice_id.split("/")[1])
    assert {"title", "marks", "evidence"} <= set(row)


def test_json_slice_row_reads_its_title_from_the_plan(run):
    entity = _entity_of(run)
    row = next(r for r in entity["slices"] if r["id"] == "alpha/1")
    assert row["title"] == "Alpha first"


def test_json_escalated_slice_reads_in_progress_with_the_escalated_mark(run):
    entity = _entity_of(run)
    row = next(r for r in entity["slices"] if r["id"] == "alpha/8")
    assert row["state"] == "in progress"
    assert "escalated" in row["marks"]
    plain = next(r for r in entity["slices"] if r["id"] == "alpha/2")
    assert "escalated" not in plain["marks"]


def test_json_labels_each_slice_with_its_evidence(run):
    entity = _entity_of(run)
    by_id = {row["id"]: row for row in entity["slices"]}
    for slice_id in ("alpha/1", "alpha/2", "alpha/3", "beta/11", "gamma/21"):
        assert by_id[slice_id]["evidence"] == "tracker", slice_id
    assert by_id["alpha/6"]["evidence"] == "none"


def test_json_slice_with_no_tracker_record_reads_unknown(run):
    entity = _entity_of(run)
    row = next(r for r in entity["slices"] if r["id"] == "alpha/6")
    assert row["state"] == "unknown"


def test_state_cell_sets_no_count(run):
    entity = _entity_of(run)
    by_id = {row["id"]: row for row in entity["slices"]}
    assert by_id["alpha/3"]["state"] == "planned"  # the table cell says done
    assert by_id["alpha/1"]["state"] == "validated"  # the table cell says pending


def test_json_epic_delivered_for_another_member_counts_once(run):
    entity = _entity_of(run)
    counted = {row["id"] for row in entity["slices"]}
    assert not (counted & UNCOUNTED_SLICES), sorted(counted & UNCOUNTED_SLICES)
    epic_ids = [row["id"] for row in entity["epics"]]
    assert "alpha/E2" not in epic_ids
    assert len(epic_ids) == len(set(epic_ids))


def test_json_delivering_member_counts_its_own_epics_under_its_row(run):
    entity = _entity_of(run)
    rows = [row for row in entity["epics"] if row["member"] == "gamma"]
    assert [row["id"] for row in rows] == ["gamma/E1"]


def test_json_left_member_counts_nothing(run):
    entity = _entity_of(run)
    assert not [row for row in entity["slices"] if row["member"] == "delta"]
    assert not [row for row in entity["epics"] if row["member"] == "delta"]
    delta = next(m for m in entity["members"] if m["program"] == "delta")
    assert delta["slices"] == _full({})


def test_json_epic_rows_hold_one_row_for_each_counted_epic(run):
    entity = _entity_of(run)
    ids = [row["id"] for row in entity["epics"]]
    assert sorted(ids) == sorted(EPIC_ROWS), f"epic ids: {sorted(ids)}"
    assert not (set(ids) & UNCOUNTED_EPICS)


@pytest.mark.parametrize("epic_id", sorted(EPIC_ROWS))
def test_json_epic_reads_its_state_from_its_slices(run, epic_id):
    entity = _entity_of(run)
    row = next(r for r in entity["epics"] if r["id"] == epic_id)
    member, state, counts = EPIC_ROWS[epic_id]
    assert row["member"] == member
    assert row["state"] == state
    assert row["slices"] == _full(counts)
    assert {"board_state", "marks", "evidence"} <= set(row)


def test_json_superseded_program_shows_every_slice_as_cut(run):
    entity = _entity_of(run)
    rows = [r for r in entity["slices"] if r["member"] == "omega"]
    assert [r["state"] for r in rows] == ["cut", "cut", "cut"]


def test_json_totals_count_slices_and_epics_in_the_seven_states(run):
    entity = _entity_of(run)
    totals = entity["totals"]
    for kind, expected in (("slices", SLICE_TOTALS), ("epics", EPIC_TOTALS)):
        counted = {state: totals[kind].get(state) for state in SLICE_STATES}
        assert counted == _full(expected), f"totals.{kind}: {totals[kind]}"


def test_json_totals_agree_with_the_rows(run):
    entity = _entity_of(run)
    for state in SLICE_STATES:
        in_rows = sum(1 for row in entity["slices"] if row["state"] == state)
        assert entity["totals"]["slices"].get(state) == in_rows, state
        epics_in_rows = sum(1 for row in entity["epics"] if row["state"] == state)
        assert entity["totals"]["epics"].get(state) == epics_in_rows, state
