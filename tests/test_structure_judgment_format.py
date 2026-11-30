"""The Structure block format of structure-judgment.md is the format the gate reads (structure-tidy-step/E1, slice 6).

VALIDATE copies the fenced format block of structure-judgment.md and fills it in.
structure_gate.py reads that block. Each confirmed item needs a Key line and a
Scope line. These tests check the format, not its wording:

- The fenced block that starts with the Structure heading holds one Key line and
  one Scope line for each item.
- A filled copy of the block, given to structure_gate.check, parses the Key and
  Scope of each item, and the gate passes or fails on the route of that key.

Run with: uv run pytest tests/test_structure_judgment_format.py -q
"""
from __future__ import annotations

import importlib.util
import re
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent
SHARED_DIR = REPO_ROOT / "shared"
REFERENCE = REPO_ROOT / "plugins" / "implement" / "skills" / "build" / "references" / "structure-judgment.md"
GATE_PATH = REPO_ROOT / "plugins" / "implement" / "scripts" / "structure_gate.py"
SLICE = "demo-E1-s6"
KEY = "name-stem-cluster|src/app|widget"

sys.path.insert(0, str(SHARED_DIR))

from tracker_port.record import TrackerRecord  # noqa: E402

FENCE_RE = re.compile(r"^```[^\n]*\n(.*?)^```[ \t]*$", re.M | re.S)
ITEM_LINE_RE = re.compile(r"^- \[[^\]]*\]", re.M)
KEY_LINE_RE = re.compile(r"^[ \t]+Key:", re.M)
SCOPE_LINE_RE = re.compile(r"^[ \t]+Scope:", re.M)


def _format_block() -> str:
    """Return the fenced block of the reference whose first line is the Structure heading."""
    assert REFERENCE.is_file(), f"{REFERENCE} does not exist"
    blocks = [m.group(1) for m in FENCE_RE.finditer(REFERENCE.read_text(encoding="utf-8"))]
    found = [block for block in blocks if block.lstrip().startswith("### Structure")]
    assert len(found) == 1, f"expected one fenced Structure block in {REFERENCE}, found {len(found)}"
    return found[0]


def _fill(block: str, label: str, key: str, scope: str) -> str:
    """Fill the block the way VALIDATE does: set the label of the item, and the value of its Key and Scope lines."""
    filled = re.sub(r"^- \[[^\]]*\]", f"- [{label}]", block, flags=re.M)
    filled = re.sub(r"^([ \t]+Key:).*$", lambda m: f"{m.group(1)} {key}", filled, flags=re.M)
    filled = re.sub(r"^([ \t]+Scope:).*$", lambda m: f"{m.group(1)} {scope}", filled, flags=re.M)
    return filled


def load_gate():
    """Load structure_gate.py by path. A missing module is an assertion failure, not an import error."""
    assert GATE_PATH.is_file(), f"{GATE_PATH} does not exist"
    spec = importlib.util.spec_from_file_location("structure_gate", GATE_PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def record(id, *, lifecycle="closed", envelope=None, blocked_by=()):
    return TrackerRecord(
        id=id,
        kind="slice",
        parent="demo-E1",
        blocked_by=tuple(blocked_by),
        lifecycle=lifecycle,
        assignee=None,
        envelope=dict(envelope or {}),
        external_ref=None,
    )


def tidy(id, keys, *, outcome=None, blocked_by=()):
    envelope = {"tidy": True, "finding_keys": tuple(keys)}
    if outcome is not None:
        envelope["outcome"] = outcome
    return record(id, envelope=envelope, blocked_by=blocked_by)


def slice_under_check():
    return record(SLICE, lifecycle="in_progress")


def recorded(id, key):
    """A slice of the standing program that holds one finding key."""
    return record(id, lifecycle="open", envelope={"finding_key": key})


def test_format_block_has_one_key_line_and_one_scope_line_per_item():
    block = _format_block()
    items = ITEM_LINE_RE.findall(block)
    assert items, f"the Structure block has no item line: {block!r}"
    keys = KEY_LINE_RE.findall(block)
    scopes = SCOPE_LINE_RE.findall(block)
    assert len(keys) == len(items), f"{len(items)} items but {len(keys)} Key lines in the format block"
    assert len(scopes) == len(items), f"{len(items)} items but {len(scopes)} Scope lines in the format block"


@pytest.mark.parametrize("scope", ["epic", "outside"])
def test_gate_parses_the_filled_key_and_scope_of_a_confirmed_item(scope):
    gate = load_gate()
    text = _fill(_format_block(), "confirmed", KEY, scope)
    items = gate.structure_items(text)
    assert len(items) == 1, f"the gate reads {len(items)} items from the filled block, expected 1"
    assert items[0]["label"] == "confirmed", f"the gate reads label {items[0]['label']!r}"
    assert items[0]["key"] == KEY, f"the gate reads key {items[0]['key']!r}, expected {KEY!r}"
    assert items[0]["scope"] == scope, f"the gate reads scope {items[0]['scope']!r}, expected {scope!r}"


def test_gate_passes_an_outside_key_that_a_closed_tidy_slice_fixes():
    gate = load_gate()
    text = _fill(_format_block(), "confirmed", KEY, "outside")
    records = [slice_under_check(), tidy("demo-E1-t1", [KEY], blocked_by=(SLICE,))]
    assert gate.check(text, SLICE, records) == []


def test_gate_fails_an_outside_key_with_no_route_and_names_the_key():
    gate = load_gate()
    text = _fill(_format_block(), "confirmed", KEY, "outside")
    reasons = gate.check(text, SLICE, [slice_under_check()])
    assert reasons and any(KEY in reason for reason in reasons), (
        f"the gate must fail and name {KEY}, got {reasons}"
    )


def test_gate_passes_an_epic_key_with_an_escalated_tidy_slice_and_a_record():
    gate = load_gate()
    text = _fill(_format_block(), "confirmed", KEY, "epic")
    records = [
        slice_under_check(),
        recorded("demo-E1-s2", KEY),
        tidy("demo-E1-t1", [KEY], outcome="escalated", blocked_by=(SLICE,)),
    ]
    assert gate.check(text, SLICE, records) == []
