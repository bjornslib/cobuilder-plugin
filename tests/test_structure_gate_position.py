"""Tests for the position of a tidy route, plugins/implement/scripts/structure_gate.py.

Slice 21 of structure-tidy-step/E1. check(attempt_text, slice_id, records)
reads the confirmed items of the ### Structure block of one VALIDATE attempt
file, as in tests/test_structure_gate.py.

Rules under test:
- A tidy slice routes a key for slice N only when it comes after slice N. Its
  blocked_by chain, followed back through tidy slices only, must reach the
  record of slice N.
- An earlier tidy slice that holds the same key does not route it. The gate
  fails and names the key.
- A tidy slice right after slice N routes the key, in state open, in_progress,
  or closed. A second tidy slice after the first also routes it. An escalated
  or skipped tidy slice after N does not route it.
- The outside scope path through a recorded finding_key does not change.

Run with: uv run pytest tests/test_structure_gate_position.py -q
"""
from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent
SHARED_DIR = REPO_ROOT / "shared"
GATE_PATH = REPO_ROOT / "plugins" / "implement" / "scripts" / "structure_gate.py"
sys.path.insert(0, str(SHARED_DIR))

from tracker_port.record import TrackerRecord  # noqa: E402

SLICE = "demo-E1-s19"
PREVIOUS = "demo-E1-s18"
KEY = "name-stem-cluster|src/app|widget"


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


def slice_under_check():
    return record(SLICE, blocked_by=(PREVIOUS,), lifecycle="in_progress")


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
        "Slice: 19  |  Attempt: 1  |  Score: 0.95\n\n"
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


def earlier_tidy_chain(tidy_record):
    """Slice 11, then tidy slice t12 after it, then slice 18 that waits on t12, then the slice under check.

    The tidy slice t12 is an earlier tidy slice. It does not reach slice 19.
    """
    return [
        record("demo-E1-s11"),
        tidy_record,
        record(PREVIOUS, blocked_by=(tidy_record.id,)),
        slice_under_check(),
    ]


# --- point 2: an earlier tidy slice does not route a key (fails on today's code) ---


@pytest.mark.parametrize("lifecycle", ["open", "in_progress", "closed"])
def test_epic_key_held_by_earlier_tidy_slice_fails_and_names_it(lifecycle):
    t12 = tidy("demo-E1-t12", [KEY], blocked_by=("demo-E1-s11",), lifecycle=lifecycle)
    text = attempt(item("confirmed", KEY, "epic"))
    assert_names(run_check(text, earlier_tidy_chain(t12)), KEY)


@pytest.mark.parametrize("lifecycle", ["open", "in_progress", "closed"])
def test_outside_key_held_by_earlier_tidy_slice_fails_and_names_it(lifecycle):
    t12 = tidy("demo-E1-t12", [KEY], blocked_by=("demo-E1-s11",), lifecycle=lifecycle)
    text = attempt(item("confirmed", KEY, "outside"))
    assert_names(run_check(text, earlier_tidy_chain(t12)), KEY)


def test_escalated_tidy_slice_before_slice_does_not_open_the_backlog_route():
    # An escalated tidy slice opens the backlog route for an epic key, but only when it comes after slice 19.
    t12 = tidy("demo-E1-t12", [KEY], blocked_by=("demo-E1-s11",), outcome="escalated")
    records = earlier_tidy_chain(t12) + [recorded("standing-s1", KEY)]
    text = attempt(item("confirmed", KEY, "epic"))
    assert_names(run_check(text, records), KEY)


def test_epic_key_held_by_earlier_tidy_slice_and_recorded_still_fails():
    # The record gives a standing route, but an epic key also needs an escalated tidy slice.
    t12 = tidy("demo-E1-t12", [KEY], blocked_by=("demo-E1-s11",))
    records = earlier_tidy_chain(t12) + [recorded("standing-s1", KEY)]
    text = attempt(item("confirmed", KEY, "epic"))
    assert_names(run_check(text, records), KEY)


def test_tidy_slice_behind_a_non_tidy_slice_does_not_route_a_key():
    # The chain is t21 -> s20 -> slice 19. s20 is not tidy, so the walk back stops at s20.
    s20 = record("demo-E1-s20", blocked_by=(SLICE,))
    t21 = tidy("demo-E1-t21", [KEY], blocked_by=("demo-E1-s20",))
    text = attempt(item("confirmed", KEY, "epic"))
    assert_names(run_check(text, [slice_under_check(), s20, t21]), KEY)


# --- point 3: a tidy slice after slice 19 routes the key (passes on today's code) ---


@pytest.mark.parametrize("lifecycle", ["open", "in_progress", "closed"])
def test_tidy_slice_right_after_slice_routes_a_key(lifecycle):
    t19 = tidy("demo-E1-t19", [KEY], blocked_by=(SLICE,), lifecycle=lifecycle)
    text = attempt(item("confirmed", KEY, "epic"))
    assert run_check(text, [slice_under_check(), t19]) == []


@pytest.mark.parametrize("holder", ["first", "second"])
def test_second_tidy_slice_after_the_first_routes_a_key(holder):
    keys_first = (KEY,) if holder == "first" else ()
    keys_second = (KEY,) if holder == "second" else ()
    t19a = tidy("demo-E1-t19a", keys_first, blocked_by=(SLICE,), lifecycle="closed")
    t19b = tidy("demo-E1-t19b", keys_second, blocked_by=("demo-E1-t19a",), lifecycle="open")
    text = attempt(item("confirmed", KEY, "epic"))
    assert run_check(text, [slice_under_check(), t19a, t19b]) == []


def test_route_after_slice_passes_when_an_earlier_tidy_slice_also_holds_the_key():
    t12 = tidy("demo-E1-t12", [KEY], blocked_by=("demo-E1-s11",))
    t19 = tidy("demo-E1-t19", [KEY], blocked_by=(SLICE,), lifecycle="open")
    text = attempt(item("confirmed", KEY, "epic"))
    records = earlier_tidy_chain(t12) + [t19]
    assert run_check(text, records) == []


@pytest.mark.parametrize("outcome", ["escalated", "skipped"])
def test_escalated_or_skipped_tidy_slice_after_slice_does_not_route_a_key(outcome):
    t19 = tidy("demo-E1-t19", [KEY], blocked_by=(SLICE,), lifecycle="open", outcome=outcome)
    text = attempt(item("confirmed", KEY, "outside"))
    assert_names(run_check(text, [slice_under_check(), t19]), KEY)


# --- point 4: the outside path through a recorded finding_key does not change (passes on today's code) ---


def test_outside_key_recorded_in_standing_program_still_passes():
    text = attempt(item("confirmed", KEY, "outside"))
    records = [slice_under_check(), recorded("standing-s1", KEY)]
    assert run_check(text, records) == []


def test_outside_key_recorded_still_passes_with_an_earlier_tidy_slice_holding_it():
    t12 = tidy("demo-E1-t12", [KEY], blocked_by=("demo-E1-s11",))
    records = earlier_tidy_chain(t12) + [recorded("standing-s1", KEY)]
    text = attempt(item("confirmed", KEY, "outside"))
    assert run_check(text, records) == []
