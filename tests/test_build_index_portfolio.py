"""Slice 11 of portfolio-status/E2: the index holds the portfolio and one epic state.

`build_index.py` writes the entity `portfolio` for each portfolio file, and `joins.epic_status` for each counted
epic. The schema version is 1.7. The entity holds every key of `contracts.md`, also when no evidence file exists.
An invalid file gives `status: "invalid"`, a reason, and a warning. The build still writes. A repo with no
portfolio file builds the index as before.

Readings that this file pins where the spec is silent:
- The warning for an invalid file is a line on standard error that starts with `warning:` and names the folder.
- An invalid entity holds `id`, `status`, and `reason`. It holds no epic row and no slice row.
- `drift` and `unmatched_pull_requests` are lists in the index entity, and they are empty when nothing drifts or
  when no evidence file exists. The report may omit them.
- An epic of a counted member reads the epic state in `joins.epic_status`, also when the member is a design whose
  epic had another word. An epic outside every portfolio keeps its word.

Run with: uv run pytest tests/test_build_index_portfolio.py -q
"""
from __future__ import annotations

import json

import pytest

import _epic_corpus as epic_corpus
import _portfolio_corpus as corpus
import _portfolio_index_support as support
from _portfolio_corpus import PORTFOLIO

TOP_KEYS = {
    "id", "name", "title", "outcome", "status", "evidence", "members", "slices", "epics", "totals", "score",
    "hours", "drift", "unmatched_pull_requests", "warnings",
}
EVIDENCE_KEYS = {"tracker", "reason", "merged_pull_requests"}
MEMBER_KEYS = {"program", "stage", "stage_source", "left", "counts_as", "slices"}
SLICE_KEYS = {"id", "epic", "member", "n", "title", "state", "marks", "evidence"}
EPIC_KEYS = {"id", "member", "state", "board_state", "marks", "evidence", "slices"}
SCORE_KEYS = {"mean", "lowest", "lowest_slice", "unscored", "escalated"}
HOURS_KEYS = {"human", "ai", "known", "closed"}
DRIFT_KEYS = {"id", "table_says", "derived", "repair"}
OLD_ENTITY_KINDS = {
    "adr", "architecture_doc", "boundary_rule", "context", "design", "district", "epic", "epic_design",
    "interaction_design", "product_doc", "program_design", "publication", "pull_request", "rubric", "slice",
    "slice_hours",
}
OLD_JOIN_KEYS = {
    "adr_to_context", "adr_to_district", "adr_to_pull_request", "context_verifies_district", "design_tracker",
    "district_uncovered", "epic_status", "epic_to_pull_request", "feature_gates", "slice_to_epic",
    "slice_to_epic_unresolved", "tracker",
}
OLD_WORDS = {"unstarted", "completed", "superseded", "in_progress"}


@pytest.fixture()
def built(tmp_path, monkeypatch):
    repo = support.make_index_repo(tmp_path)
    index, failures = support.build(repo, monkeypatch)
    assert failures == [], failures
    return index


def entity_of(index: dict) -> dict:
    held = support.portfolios_of(index)
    assert PORTFOLIO in held, f"the index holds no portfolio entity {PORTFOLIO}: {sorted(held)}"
    return held[PORTFOLIO]


def missing(keys: set[str], row: dict) -> list[str]:
    return sorted(keys - set(row))


# ---- the schema version and the entity ----


def test_the_schema_version_is_1_7(built) -> None:
    assert built["schema_version"] == "1.7"


def test_the_index_holds_one_entity_for_the_valid_file(built) -> None:
    held = built["entities"].get("portfolio")

    assert [entity.get("id") for entity in held or []] == [PORTFOLIO], held
    entity = held[0]
    assert (entity["name"], entity["status"]) == (PORTFOLIO, "ok")
    assert entity["title"] == corpus.PORTFOLIO_FILE["title"]
    assert entity["outcome"] == corpus.PORTFOLIO_FILE["outcome"]


def test_the_entity_holds_every_top_level_key_of_contracts(built) -> None:
    assert missing(TOP_KEYS, entity_of(built)) == []


def test_the_evidence_holds_its_three_keys(built) -> None:
    assert missing(EVIDENCE_KEYS, entity_of(built)["evidence"]) == []
    assert entity_of(built)["evidence"]["tracker"] == "ok"


def test_each_member_row_holds_its_keys_and_the_seven_counts(built) -> None:
    members = entity_of(built)["members"]

    assert [m["program"] for m in members] == ["alpha", "beta", "gamma", "delta", "omega"]
    for row in members:
        assert missing(MEMBER_KEYS, row) == [], row
        assert set(row["slices"]) >= set(corpus.SLICE_STATES), row["slices"]
    by_program = {m["program"]: m for m in members}
    assert by_program["gamma"]["counts_as"] == "alpha/E2"
    assert by_program["delta"]["left"] == {"date": "2026-11-30", "reason": "Cut from the build"}


def test_each_slice_row_holds_its_keys(built) -> None:
    rows = entity_of(built)["slices"]

    assert rows, "the entity holds no slice row"
    for row in rows:
        assert missing(SLICE_KEYS, row) == [], row


def test_each_epic_row_holds_its_keys_and_the_seven_counts(built) -> None:
    rows = entity_of(built)["epics"]

    assert [row["id"] for row in rows] == ["alpha/E1", "alpha/E3", "beta/E1", "beta/E2", "gamma/E1", "omega/E1"]
    for row in rows:
        assert missing(EPIC_KEYS, row) == [], row
        assert set(row["slices"]) >= set(corpus.SLICE_STATES), row["slices"]


def test_the_score_and_the_hours_hold_their_keys(built) -> None:
    entity = entity_of(built)

    assert missing(SCORE_KEYS, entity["score"]) == []
    assert missing(HOURS_KEYS, entity["hours"]) == []


def test_the_totals_hold_the_counts_of_slices_and_of_epics(built) -> None:
    totals = entity_of(built)["totals"]

    assert set(totals) >= {"slices", "epics"}
    assert set(totals["slices"]) >= set(corpus.SLICE_STATES)
    assert set(totals["epics"]) >= set(corpus.SLICE_STATES)


def test_each_drift_row_holds_its_keys(built) -> None:
    rows = entity_of(built)["drift"]

    assert rows, "the corpus has State cells that disagree with the tracker"
    for row in rows:
        assert missing(DRIFT_KEYS, row) == [], row


def test_the_unmatched_pull_requests_key_is_a_list_with_no_evidence_file(built) -> None:
    assert entity_of(built).get("unmatched_pull_requests") == []


def test_the_drift_key_is_an_empty_list_when_nothing_drifts(tmp_path, monkeypatch) -> None:
    repo = support.make_index_repo(tmp_path)
    (repo / ".cobuilder" / "tracker.yaml").unlink()
    index, failures = support.build(repo, monkeypatch)

    assert failures == [], failures
    assert entity_of(index).get("drift") == []


def test_the_entity_of_the_index_equals_the_entity_of_the_report(tmp_path, monkeypatch) -> None:
    repo = support.make_index_repo(tmp_path)
    index, _ = support.build(repo, monkeypatch)
    result = corpus.run_report(repo, PORTFOLIO, "--json")
    assert result.returncode == 0, result.stderr

    reported = json.loads(result.stdout)

    held = {key: value for key, value in entity_of(index).items() if key != "unmatched_pull_requests"}
    reported.pop("unmatched_pull_requests", None)
    assert held == reported


# ---- joins.epic_status ----


def test_joins_epic_status_holds_the_epic_state_of_each_counted_epic(built) -> None:
    status = built["joins"]["epic_status"]

    for row in entity_of(built)["epics"]:
        assert status.get(row["id"]) == row["state"], f"{row['id']}: {status.get(row['id'])!r} against {row['state']!r}"


def test_epic_status_holds_a_word_for_a_counted_epic_that_no_design_declares(built) -> None:
    assert built["joins"]["epic_status"].get("gamma/E1") == "planned"
    assert built["joins"]["epic_status"].get("alpha/E1") == "in progress"


def test_the_epic_state_replaces_the_old_word_of_a_design_epic(built) -> None:
    status = built["joins"]["epic_status"]

    assert status.get("beta/E1") == "validated"
    assert status.get("beta/E2") == "planned"
    assert status.get("omega/E1") == "cut"


def test_an_epic_outside_every_portfolio_keeps_its_old_word(built) -> None:
    assert built["joins"]["epic_status"].get("outside/E1") == "completed"


def test_a_delivered_epic_that_counts_under_another_member_holds_no_second_word(built) -> None:
    ids = {row["id"] for row in entity_of(built)["epics"]}

    assert "alpha/E2" not in ids
    assert "alpha/E2" not in built["joins"]["epic_status"]


def test_a_merged_pull_request_on_a_closed_epic_reads_merged(tmp_path, monkeypatch) -> None:
    repo = support.make_index_repo(tmp_path)
    support.add_merged_pull_request(repo)

    index, _ = support.build(repo, monkeypatch)

    assert index["joins"]["epic_status"].get("beta/E1") == "merged"
    assert entity_of(index)["evidence"]["merged_pull_requests"] == "2026-12-14"


def test_a_slice_branch_in_the_integration_branch_reads_integrated(tmp_path, monkeypatch) -> None:
    repo = support.make_index_repo(tmp_path)
    support.add_integration(repo, ["claude/sn-w3-n11", "origin/claude/sn-w3-n12"])

    index, _ = support.build(repo, monkeypatch)

    assert index["joins"]["epic_status"].get("beta/E1") == "integrated"


def test_with_an_unreadable_tracker_the_build_writes_and_a_matched_epic_reads_merged_by_pull_request(
    tmp_path, monkeypatch
) -> None:
    repo = support.make_index_repo(tmp_path)
    support.make_tracker_unreadable(repo, tmp_path)
    support.add_merged_pull_request(repo)

    index, failures = support.build(repo, monkeypatch)

    assert failures == [], failures
    entity = entity_of(index)
    assert entity["evidence"]["tracker"] == "unreadable"
    assert index["joins"]["epic_status"].get("beta/E1") == "merged by pull request"
    assert index["joins"]["epic_status"].get("alpha/E1") == "unknown"


# ---- an invalid portfolio file ----

INVALID_SHAPE = json.dumps({"name": "invalid-shape", "title": "Invalid shape", "outcome": "x"})


def test_an_invalid_file_gives_an_entity_with_status_invalid_and_a_reason(tmp_path, monkeypatch) -> None:
    repo = support.make_index_repo(tmp_path)
    support.write_portfolio(repo, "invalid-shape", INVALID_SHAPE)

    index, failures = support.build(repo, monkeypatch)

    assert failures == [], failures
    invalid_entity = support.portfolios_of(index).get("invalid-shape", {})
    assert invalid_entity.get("status") == "invalid", invalid_entity
    assert isinstance(invalid_entity.get("reason"), str) and "members" in invalid_entity["reason"], invalid_entity
    assert not invalid_entity.get("epics") and not invalid_entity.get("slices"), "an invalid entity holds no count"


def test_an_invalid_file_leaves_the_valid_portfolio_whole(tmp_path, monkeypatch) -> None:
    repo = support.make_index_repo(tmp_path)
    support.write_portfolio(repo, "invalid-shape", INVALID_SHAPE)

    index, _ = support.build(repo, monkeypatch)

    assert entity_of(index)["status"] == "ok"
    assert index["joins"]["epic_status"].get("alpha/E1") == "in progress"


def test_a_file_that_is_not_json_gives_status_invalid(tmp_path, monkeypatch) -> None:
    repo = support.make_index_repo(tmp_path)
    support.write_portfolio(repo, "garbled", "{ this is not json")

    index, failures = support.build(repo, monkeypatch)

    assert failures == [], failures
    garbled = support.portfolios_of(index).get("garbled", {})
    assert garbled.get("status") == "invalid", garbled
    assert garbled.get("reason"), garbled


def test_an_invalid_file_prints_a_warning_that_names_the_folder(tmp_path, monkeypatch, capsys) -> None:
    repo = support.make_index_repo(tmp_path)
    support.write_portfolio(repo, "invalid-shape", INVALID_SHAPE)

    support.build(repo, monkeypatch)

    lines = [line for line in capsys.readouterr().err.splitlines() if line.startswith("warning:") and "invalid-shape" in line]
    assert lines, "no warning line names the folder invalid-shape"


def test_a_program_in_two_portfolios_makes_both_invalid_and_counts_no_epic(tmp_path, monkeypatch) -> None:
    repo = support.make_index_repo(tmp_path)
    rival = {"name": "rival", "title": "Rival", "outcome": "x", "members": [{"program": "alpha"}]}
    support.write_portfolio(repo, "rival", json.dumps(rival))

    index, failures = support.build(repo, monkeypatch)

    assert failures == [], failures
    held = support.portfolios_of(index)
    assert (held.get(PORTFOLIO, {}).get("status"), held.get("rival", {}).get("status")) == ("invalid", "invalid")
    assert "alpha/E1" not in index["joins"]["epic_status"]


def test_the_build_script_writes_the_index_files_with_an_invalid_file(tmp_path) -> None:
    repo = support.make_index_repo(tmp_path)
    support.write_portfolio(repo, "invalid-shape", INVALID_SHAPE)

    result = support.build_script(repo, tmp_path / "bin-gh")

    assert result.returncode == 0, result.stderr
    written = json.loads((repo / support.SELF_DATA / "index.json").read_text(encoding="utf-8"))
    assert support.portfolios_of(written).get("invalid-shape", {}).get("status") == "invalid"
    assert (repo / support.SELF_DATA / "index.js").is_file()


# ---- a repo with no portfolio file ----


def test_a_repo_with_no_portfolio_file_builds_the_same_index_as_before(tmp_path, monkeypatch) -> None:
    repo = epic_corpus.make_stage_repo(tmp_path)

    index, joins, _ = epic_corpus.build_joins(repo, monkeypatch)

    assert "portfolio" not in index["entities"]
    assert set(index["entities"]) == OLD_ENTITY_KINDS
    assert set(joins) == OLD_JOIN_KEYS
    assert set(joins["epic_status"].values()) <= OLD_WORDS, joins["epic_status"]
    assert index["schema_version"] == "1.7"
