"""Slice 4: a slice id of the plan matches a record of the tracker, and the files adapter counts as no tracker.

The beads fixture names its slices `demo-E1-s1` to `demo-E1-s3`. The plan names them `demo/1` to `demo/3`.
The fold keys each record by `<program>/<n>` before it reads a state. A table cell sets no state.
"""
from __future__ import annotations

import json

import _portfolio_corpus as corpus
import _tracker_port_support as support  # noqa: F401  (puts shared on sys.path)
from _beads_support import BEADS_DIR
from _portfolio_corpus import PORTFOLIO

PROGRAM = "demo"
FIXTURE_IDS = ["demo-E1-s1", "demo-E1-s2", "demo-E1-s3"]


class _ReplayRunner:
    def __init__(self, stdout: str) -> None:
        self.stdout = stdout

    def run(self, args: list[str]) -> str:
        assert list(args) == ["list", "--json", "--all"], args
        return self.stdout


def _beads_snapshot():
    from tracker_port.beads import BeadsAdapter
    from tracker_port.reader import TrackerSnapshot, epic_key

    transcript = json.loads((BEADS_DIR / "transcripts" / "list.json").read_text(encoding="utf-8"))
    adapter = BeadsAdapter(_ReplayRunner(transcript["stdout"]))
    return TrackerSnapshot(
        programs={r.id: r for r in adapter.list_programs()},
        epics={epic_key(r.parent or "", r.id): r for r in adapter.list_epics()},
        slices={r.id: r for r in adapter.list_slices()},
        pull_requests={},
        ready=None,
        error=None,
    )


def _plan():
    from member_plan import MemberPlan, PlanEpic, PlanSlice

    rows = tuple(PlanSlice(f"{PROGRAM}/{n}", n, f"{PROGRAM}/E1", f"Slice {n}") for n in (1, 2, 3))
    return MemberPlan(PROGRAM, (PlanEpic(f"{PROGRAM}/E1", rows),))


def _fold_of_fixture():
    import portfolio_fold
    from portfolio import Member, Portfolio

    snapshot = _beads_snapshot()
    member = Member(program=PROGRAM, counts_as=None, slice_branch=None, left=None)
    portfolio = Portfolio(name="p", title="P", outcome="o", integration_branch=None, members=(member,))
    facts = portfolio_fold.facts_of_snapshot(snapshot)
    entity = portfolio_fold.fold_portfolio(portfolio_fold.FoldInputs(portfolio, {PROGRAM: _plan()}, facts, {PROGRAM: None}))
    return snapshot, facts, entity


def test_beads_fixture_slice_ids_differ_from_the_plan_ids():
    snapshot, _, _ = _fold_of_fixture()
    assert sorted(snapshot.slices) == FIXTURE_IDS
    assert not any("/" in slice_id for slice_id in snapshot.slices)


def test_beads_fixture_slices_are_keyed_by_program_and_number():
    _, facts, _ = _fold_of_fixture()
    assert sorted(facts.slices) == [f"{PROGRAM}/{n}" for n in (1, 2, 3)]


def test_beads_fixture_slices_do_not_read_unknown():
    _, _, entity = _fold_of_fixture()
    states = {row["id"]: row["state"] for row in entity["slices"]}
    assert states == {"demo/1": "validated", "demo/2": "in progress", "demo/3": "planned"}
    assert entity["totals"]["slices"].get("unknown", 0) == 0
    assert {row["evidence"] for row in entity["slices"]} == {"tracker"}


def test_files_adapter_as_only_source_counts_as_no_tracker_and_no_cell_sets_a_state(tmp_path):
    repo = corpus.make_portfolio_repo(tmp_path)
    (repo / ".cobuilder" / "tracker.yaml").unlink()
    result = corpus.run_report(repo, PORTFOLIO, "--json")
    assert result.returncode == 0, f"exit {result.returncode}: {result.stderr}{result.stdout}"
    entity = json.loads(result.stdout)
    assert entity["evidence"]["tracker"] == "none"
    by_id = {row["id"]: row for row in entity["slices"]}
    assert by_id["alpha/3"]["state"] == "unknown"  # the table cell says done
    counted = [row for row in entity["slices"] if row["state"] != "cut"]
    assert counted and {row["state"] for row in counted} == {"unknown"}, "a table cell set a state"
    assert {row["evidence"] for row in counted} == {"none"}


def test_a_tracker_slice_with_a_plan_id_keeps_its_key():
    import dataclasses

    import portfolio_fold

    snapshot = _beads_snapshot()
    renamed = dataclasses.replace(snapshot.slices["demo-E1-s1"], id="demo/9")
    snapshot.slices = {"demo/9": renamed}
    assert list(portfolio_fold.facts_of_snapshot(snapshot).slices) == ["demo/9"]
