"""Tests for the structure gate, plugins/implement/scripts/structure_gate.py.

Slice 5 of structure-tidy-step/E1. check(attempt_text, slice_id, records)
reads the confirmed items of the ### Structure block of one VALIDATE attempt
file. Each item has a Key line and a Scope line. The check returns the failure
reasons, and an empty list when the gate passes.

Rules under test:
- Only a confirmed item counts. Accepted and dismissed items never fail.
- A confirmed key is routed by a tidy slice whose finding_keys hold it, when the
  tidy slice is open, or closed and not escalated or skipped.
- A confirmed key is recorded by a slice whose finding_key equals it.
- A key that is neither fixed nor recorded fails, and the reason names it.
- A Scope: epic key that is only recorded needs an escalated tidy slice.
- A third tidy slice in a row, ending at the slice under check, fails.
- An attempt with no Structure block passes.

Run with: uv run pytest tests/test_structure_gate.py -q
"""
from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
SHARED_DIR = REPO_ROOT / "shared"
GATE_PATH = REPO_ROOT / "plugins" / "implement" / "scripts" / "structure_gate.py"
sys.path.insert(0, str(SHARED_DIR))

from tracker_port.record import TrackerRecord  # noqa: E402

SLICE = "demo-E1-s5"
KEY = "name-stem-cluster|src/app|widget"
OTHER_KEY = "crowded-folder|src/app"


def load_gate():
    """Load structure_gate.py by path. A missing module is an assertion failure, not an import error."""
    assert GATE_PATH.is_file(), f"{GATE_PATH} does not exist, so structure_gate.check is not implemented"
    spec = importlib.util.spec_from_file_location("structure_gate", GATE_PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def record(id, *, kind="slice", blocked_by=(), lifecycle="closed", envelope=None):
    return TrackerRecord(
        id=id,
        kind=kind,
        parent="demo-E1",
        blocked_by=tuple(blocked_by),
        lifecycle=lifecycle,
        assignee=None,
        envelope=dict(envelope or {}),
        external_ref=None,
    )


def tidy(id, keys=(), *, blocked_by=(), lifecycle="closed", outcome=None):
    envelope = {"tidy": True, "finding_keys": tuple(keys)}
    if outcome is not None:
        envelope["outcome"] = outcome
    return record(id, blocked_by=blocked_by, lifecycle=lifecycle, envelope=envelope)


def recorded(id, key, *, lifecycle="open"):
    """A slice of the standing program that holds one finding key."""
    return record(id, lifecycle=lifecycle, envelope={"finding_key": key})


def slice_under_check(*, blocked_by=(), tidy_flag=False):
    envelope = {"tidy": True, "finding_keys": ()} if tidy_flag else {}
    return record(SLICE, blocked_by=blocked_by, lifecycle="in_progress", envelope=envelope)


def item(label, key, scope):
    """One Structure block item, in the format of structure-judgment.md with the Key and Scope lines."""
    return (
        f"- [{label}] name-stem-cluster src/app/widget.py\n"
        f"  Key: {key}\n"
        f"  Scope: {scope}\n"
        "  Evidence: src/app/widget.py:1\n"
        "  Reason: one line of reason\n"
    )


def attempt(*items):
    """A VALIDATE attempt file with one Structure block that holds the given items."""
    return (
        "## Validation Result — PASS\n"
        "Slice: 5  |  Attempt: 1  |  Score: 0.95\n\n"
        "### Structure\n\n"
        "Script: 3 findings, 0 not analysed.\n\n"
        + "\n".join(items)
        + "\nContract drift: none\n"
        "Cohesion: src/app/widget.py has one reason to change, and it fits.\n"
        "Dependencies: none\n"
    )


def run_check(text, records):
    return load_gate().check(text, SLICE, records)


def assert_names(reasons, key):
    assert reasons, f"the gate must fail for {key}, but it passed"
    assert any(key in reason for reason in reasons), f"no reason names {key}: {reasons}"


# --- only confirmed items count, and no block passes ---


def test_attempt_without_structure_block_passes():
    text = "## Validation Result — PASS\nSlice: 5  |  Attempt: 1  |  Score: 0.95\n"
    assert run_check(text, [slice_under_check()]) == []


def test_accepted_and_dismissed_items_never_fail():
    text = attempt(
        item("accepted", KEY, "epic"),
        item("dismissed", OTHER_KEY, "outside"),
    )
    assert run_check(text, [slice_under_check()]) == []


# --- fixed, recorded, and unrouted keys ---


def test_confirmed_key_fixed_by_closed_tidy_slice_passes():
    text = attempt(item("confirmed", KEY, "outside"))
    records = [slice_under_check(), tidy("demo-E1-t1", [KEY], blocked_by=(SLICE,))]
    assert run_check(text, records) == []


def test_open_tidy_slice_routes_a_key():
    text = attempt(item("confirmed", KEY, "outside"))
    records = [slice_under_check(), tidy("demo-E1-t1", [KEY], blocked_by=(SLICE,), lifecycle="open")]
    assert run_check(text, records) == []


def test_open_tidy_slice_that_escalated_or_skipped_does_not_route_a_key():
    text = attempt(item("confirmed", KEY, "outside"))
    for outcome in ("escalated", "skipped"):
        records = [slice_under_check(), tidy("demo-E1-t1", [KEY], lifecycle="open", outcome=outcome)]
        assert_names(run_check(text, records), KEY)


def test_confirmed_key_recorded_outside_scope_passes():
    text = attempt(item("confirmed", KEY, "outside"))
    records = [slice_under_check(), recorded("standing-s1", KEY)]
    assert run_check(text, records) == []


def test_unrouted_confirmed_key_fails_and_names_it():
    text = attempt(item("confirmed", KEY, "outside"))
    reasons = run_check(text, [slice_under_check()])
    assert_names(reasons, KEY)


def test_unrouted_epic_key_fails_and_names_it():
    text = attempt(item("confirmed", KEY, "epic"))
    assert_names(run_check(text, [slice_under_check()]), KEY)


def test_only_the_unrouted_key_is_named():
    text = attempt(
        item("confirmed", KEY, "outside"),
        item("confirmed", OTHER_KEY, "outside"),
    )
    records = [slice_under_check(), tidy("demo-E1-t1", [KEY], blocked_by=(SLICE,))]
    reasons = run_check(text, records)
    assert_names(reasons, OTHER_KEY)
    assert not any(KEY in reason for reason in reasons), reasons


# --- the route of an epic key ---


def test_epic_key_only_recorded_fails_and_names_it():
    text = attempt(item("confirmed", KEY, "epic"))
    records = [slice_under_check(), recorded("standing-s1", KEY)]
    assert_names(run_check(text, records), KEY)


def test_epic_key_recorded_with_escalated_tidy_slice_passes():
    text = attempt(item("confirmed", KEY, "epic"))
    records = [
        slice_under_check(),
        recorded("standing-s1", KEY),
        tidy("demo-E1-t1", [KEY], blocked_by=(SLICE,), outcome="escalated"),
    ]
    assert run_check(text, records) == []


def test_epic_key_fixed_by_closed_tidy_slice_passes():
    text = attempt(item("confirmed", KEY, "epic"))
    records = [slice_under_check(), tidy("demo-E1-t1", [KEY], blocked_by=(SLICE,))]
    assert run_check(text, records) == []


def test_epic_key_routed_by_open_tidy_slice_passes():
    text = attempt(item("confirmed", KEY, "epic"))
    records = [slice_under_check(), tidy("demo-E1-t1", [KEY], blocked_by=(SLICE,), lifecycle="open")]
    assert run_check(text, records) == []


# --- the cap of three tidy slices in a row ---


def test_two_tidy_slices_in_a_row_pass():
    previous = record("demo-E1-s4")
    t2 = tidy("demo-E1-t2", blocked_by=("demo-E1-s4",))
    current = slice_under_check(blocked_by=("demo-E1-t2",), tidy_flag=True)
    assert run_check(attempt(), [previous, t2, current]) == []


def test_third_tidy_slice_in_a_row_fails():
    t1 = tidy("demo-E1-t1", [KEY], blocked_by=("demo-E1-s3",))
    t2 = tidy("demo-E1-t2", blocked_by=("demo-E1-t1",))
    current = slice_under_check(blocked_by=("demo-E1-t2",), tidy_flag=True)
    text = attempt(item("confirmed", KEY, "outside"))
    reasons = run_check(text, [record("demo-E1-s3"), t1, t2, current])
    assert reasons, "a third tidy slice in a row must fail the gate"
    # No tidy slice after the slice under check holds KEY, so KEY has no route and must be named.
    assert any(KEY in reason for reason in reasons), reasons
    assert any("in a row" in reason for reason in reasons), reasons


def test_run_of_tidy_slices_stops_at_a_non_tidy_slice():
    # The chain is current -> t2 -> s4 -> t1 -> t0. Only current and t2 are a run, since s4 is not tidy.
    t0 = tidy("demo-E1-t0")
    t1 = tidy("demo-E1-t1", blocked_by=("demo-E1-t0",))
    s4 = record("demo-E1-s4", blocked_by=("demo-E1-t1",))
    t2 = tidy("demo-E1-t2", blocked_by=("demo-E1-s4",))
    current = slice_under_check(blocked_by=("demo-E1-t2",), tidy_flag=True)
    assert run_check(attempt(), [t0, t1, s4, t2, current]) == []


def test_non_tidy_slice_under_check_has_no_tidy_run():
    t1 = tidy("demo-E1-t1")
    t2 = tidy("demo-E1-t2", blocked_by=("demo-E1-t1",))
    t3 = tidy("demo-E1-t3", blocked_by=("demo-E1-t2",))
    current = slice_under_check(blocked_by=("demo-E1-t3",))
    assert run_check(attempt(), [t1, t2, t3, current]) == []
