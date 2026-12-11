"""`set_blocked_by(id, blocked_by)` makes the blocks of one record exactly the given ids.

The contract cases run on the fake adapter and on real bd in a scratch tracker (marked slow).
The replay cases count the bd calls of the beads adapter. The CLI cases run the script on the fake adapter.

Run with: uv run pytest tests/test_tracker_set_blocked_by.py -q
Run the real bd cases too with: uv run pytest tests/test_tracker_set_blocked_by.py -q -m ''
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

import _skip_slice_support as skip
import _tracker_cli_support as cli_support
from _tracker_contract_support import ids

pytest_plugins = ["_tracker_contract_support"]


def _epic(adapter: Any, id: str) -> Any:
    return next(epic for epic in adapter.list_epics() if epic.id == id)


def test_the_given_ids_replace_the_blocks_and_the_other_records_keep_theirs(adapter: Any) -> None:
    returned = adapter.set_blocked_by("demo-E3", ["demo-E1"])

    assert returned.blocked_by == ("demo-E1",)
    assert _epic(adapter, "demo-E3").blocked_by == ("demo-E1",)
    assert _epic(adapter, "demo-E2").blocked_by == ("demo-E1",)
    assert _epic(adapter, "demo-E3").parent == "demo"


def test_several_blockers_are_all_stored_and_a_repeat_changes_nothing(adapter: Any) -> None:
    first = adapter.set_blocked_by("demo-E3", ["demo-E1", "demo-E2", "demo-E1"])

    again = adapter.set_blocked_by("demo-E3", ["demo-E2", "demo-E1"])

    assert sorted(first.blocked_by) == ["demo-E1", "demo-E2"]
    assert sorted(again.blocked_by) == ["demo-E1", "demo-E2"]
    assert sorted(_epic(adapter, "demo-E3").blocked_by) == ["demo-E1", "demo-E2"]


def test_an_empty_list_clears_the_blocks_and_next_ready_reports_the_record(adapter: Any) -> None:
    assert ids(adapter.next_ready("epic")) == ["demo-E1"]

    returned = adapter.set_blocked_by("demo-E2", [])

    assert returned.blocked_by == ()
    assert _epic(adapter, "demo-E2").blocked_by == ()
    assert sorted(ids(adapter.next_ready("epic"))) == ["demo-E1", "demo-E2"]


def test_a_slice_gets_blocked_and_unblocked(adapter: Any) -> None:
    assert ids(adapter.next_ready("slice")) == ["demo-E1-s3"]

    adapter.set_blocked_by("demo-E1-s3", ["demo-E1-s2"])
    assert ids(adapter.next_ready("slice")) == []

    adapter.set_blocked_by("demo-E1-s3", [])
    assert ids(adapter.next_ready("slice")) == ["demo-E1-s3"]


def test_a_pull_request_keeps_the_epics_it_tracks(adapter: Any) -> None:
    tracks = next(r for r in adapter.list_pull_requests() if r.id == "pr-101").tracks

    adapter.set_blocked_by("pr-101", ["demo-E3"])

    record = next(r for r in adapter.list_pull_requests() if r.id == "pr-101")
    assert record.blocked_by == ("demo-E3",)
    assert sorted(record.tracks) == sorted(tracks) and tracks


@pytest.mark.parametrize(
    "id,blockers",
    [
        ("demo-E9", ["demo-E1"]),
        ("demo-E3", ["demo-E9"]),
        ("demo-E3", ["demo-E3"]),
        ("demo-E1", ["demo-E3"]),
    ],
    ids=["unknown id", "unknown blocker", "self block", "cycle"],
)
def test_a_bad_call_raises_argument_error_and_writes_nothing(adapter: Any, id: str, blockers: list[str]) -> None:
    from tracker_port.port import ArgumentError

    before = adapter.all_records()

    with pytest.raises(ArgumentError):
        adapter.set_blocked_by(id, blockers)

    assert adapter.all_records() == before


def test_the_files_adapter_refuses() -> None:
    from tracker_port.files import FilesAdapter
    from tracker_port.port import AdapterError

    with pytest.raises(AdapterError):
        FilesAdapter(Path("plans")).set_blocked_by("demo-E3", [])


def _edge_calls(runner: Any) -> list[list[str]]:
    return [call for call in list(runner.calls) if call[:2] in (["dep", "add"], ["dep", "remove"])]


def test_beads_removes_the_dropped_blocks_adds_the_new_ones_and_syncs_once() -> None:
    from tracker_port.beads import BeadsAdapter

    runner = skip.LenientRunner()
    # demo-E3 is t-anc.3, blocked by t-anc.2. demo-E1 is t-anc.1.
    record = BeadsAdapter(runner).set_blocked_by("demo-E3", ["demo-E1"])

    assert _edge_calls(runner) == [["dep", "remove", "t-anc.3", "t-anc.2"], ["dep", "add", "t-anc.3", "t-anc.1"]]
    assert runner.verbs().count("sync") == 1
    assert record.blocked_by == ("demo-E1",) and record.parent == "demo"


def test_beads_clears_with_removals_only() -> None:
    from tracker_port.beads import BeadsAdapter

    runner = skip.LenientRunner()
    record = BeadsAdapter(runner).set_blocked_by("demo-E2", [])

    assert _edge_calls(runner) == [["dep", "remove", "t-anc.2", "t-anc.1"]]
    assert record.blocked_by == ()


def test_beads_leaves_the_tracks_edges_alone() -> None:
    from tracker_port.beads import BeadsAdapter

    runner = skip.LenientRunner()
    record = BeadsAdapter(runner).set_blocked_by("pr-101", ["demo-E3"])

    assert _edge_calls(runner) == [["dep", "add", "t-4zf", "t-anc.3"]]
    assert sorted(record.tracks) == ["demo-E1", "demo-E2"]


def test_beads_with_the_blocks_already_held_writes_and_syncs_nothing() -> None:
    from tracker_port.beads import BeadsAdapter

    runner = skip.LenientRunner()
    record = BeadsAdapter(runner).set_blocked_by("demo-E2", ["demo-E1"])

    assert record.blocked_by == ("demo-E1",)
    assert set(runner.verbs()) <= {"list", "show"}, runner.calls


@pytest.mark.parametrize("id,blockers", [("demo-E9", []), ("demo-E3", ["demo-E9"]), ("demo-E1", ["demo-E3"])])
def test_beads_refuses_a_bad_call_before_any_write(id: str, blockers: list[str]) -> None:
    from tracker_port.beads import BeadsAdapter
    from tracker_port.port import ArgumentError

    runner = skip.LenientRunner()
    with pytest.raises(ArgumentError):
        BeadsAdapter(runner).set_blocked_by(id, blockers)

    assert set(runner.verbs()) <= {"list", "show"}, runner.calls


def _cli_config(tmp_path: Path) -> Path:
    import shutil

    from _tracker_port_support import CORPUS

    corpus = tmp_path / "corpus"
    shutil.copytree(CORPUS, corpus)
    return cli_support.fake_config(tmp_path, corpus, tmp_path / "state.json")


def test_cli_replaces_and_clears_the_blocks_and_the_next_call_reads_them(tmp_path: Path) -> None:
    config = _cli_config(tmp_path)

    replaced = cli_support.ok(cli_support.cli(config, tmp_path, "set-blocked-by", "demo-E3", "demo-E1"))
    cleared = cli_support.ok(cli_support.cli(config, tmp_path, "set-blocked-by", "demo-E2"))

    assert (replaced["id"], replaced["blocked_by"]) == ("demo-E3", ["demo-E1"])
    assert (cleared["id"], cleared["blocked_by"]) == ("demo-E2", [])
    ready = cli_support.ok(cli_support.cli(config, tmp_path, "next-ready", "--kind", "epic"))
    assert sorted(record["id"] for record in ready) == ["demo-E1", "demo-E2"]


def test_cli_exits_4_for_an_unknown_blocker(tmp_path: Path) -> None:
    config = _cli_config(tmp_path)

    result = cli_support.cli(config, tmp_path, "set-blocked-by", "demo-E3", "demo-E9")

    assert result.returncode == 4
    assert json.loads(result.stdout)["ok"] is False
