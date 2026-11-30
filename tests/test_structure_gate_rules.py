"""Tests for two structure gate rules that tests/test_structure_gate.py does not cover.

Slice 18 of structure-tidy-step/E1. check(attempt_text, slice_id, records)
reads the confirmed items of the ### Structure block of one VALIDATE attempt
file, as in tests/test_structure_gate.py.

Rules under test:
- A closed tidy slice that holds a key in finding_keys does not route the key
  when the slice ended escalated (envelope escalated flag, or outcome
  "escalated") or skipped (outcome "skipped").
- A confirmed item with no Key line, or an empty Key line, fails the gate, and
  the reason says so.

Run with: uv run pytest tests/test_structure_gate_rules.py -q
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

SLICE = "demo-E1-s18"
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


def tidy(id, keys=(), *, lifecycle="closed", outcome=None, escalated=None):
    envelope = {"tidy": True, "finding_keys": tuple(keys)}
    if outcome is not None:
        envelope["outcome"] = outcome
    if escalated is not None:
        envelope["escalated"] = escalated
    return record(id, lifecycle=lifecycle, envelope=envelope)


def slice_under_check():
    return record(SLICE, lifecycle="in_progress")


def item(label, key, scope):
    """One Structure block item, in the format of structure-judgment.md with the Key and Scope lines."""
    return (
        f"- [{label}] name-stem-cluster src/app/widget.py\n"
        f"  Key: {key}\n"
        f"  Scope: {scope}\n"
        "  Evidence: src/app/widget.py:1\n"
        "  Reason: one line of reason\n"
    )


def item_without_key(label, scope):
    """One Structure block item with no Key line."""
    return (
        f"- [{label}] name-stem-cluster src/app/widget.py\n"
        f"  Scope: {scope}\n"
        "  Evidence: src/app/widget.py:1\n"
        "  Reason: one line of reason\n"
    )


def attempt(*items):
    """A VALIDATE attempt file with one Structure block that holds the given items."""
    return (
        "## Validation Result — PASS\n"
        "Slice: 18  |  Attempt: 1  |  Score: 0.95\n\n"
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


# --- an escalated or skipped closed tidy slice does not route a key ---


def test_closed_tidy_slice_escalated_by_flag_does_not_route_a_key():
    text = attempt(item("confirmed", KEY, "outside"))
    records = [slice_under_check(), tidy("demo-E1-t1", [KEY], escalated=True)]
    assert_names(run_check(text, records), KEY)


def test_closed_tidy_slice_escalated_by_outcome_does_not_route_a_key():
    text = attempt(item("confirmed", KEY, "outside"))
    records = [slice_under_check(), tidy("demo-E1-t1", [KEY], outcome="escalated")]
    assert_names(run_check(text, records), KEY)


def test_closed_tidy_slice_skipped_does_not_route_a_key():
    text = attempt(item("confirmed", KEY, "outside"))
    records = [slice_under_check(), tidy("demo-E1-t1", [KEY], outcome="skipped")]
    assert_names(run_check(text, records), KEY)


# --- a confirmed item with no Key line fails the gate ---


def test_confirmed_item_without_key_line_fails_with_reason():
    text = attempt(item_without_key("confirmed", "outside"))
    reasons = run_check(text, [slice_under_check()])
    assert reasons, "a confirmed item with no Key line must fail the gate, but it passed"
    assert any("no Key line" in reason for reason in reasons), f"no reason names the missing Key line: {reasons}"


def test_confirmed_item_with_empty_key_line_fails_with_reason():
    text = attempt(item("confirmed", "", "outside"))
    reasons = run_check(text, [slice_under_check()])
    assert reasons, "a confirmed item with an empty Key line must fail the gate, but it passed"
    assert any("no Key line" in reason for reason in reasons), f"no reason names the missing Key line: {reasons}"
