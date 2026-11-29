"""Reference guards for the tidy routing in the slice loop text (structure-tidy-step/E1, slice 6).

Slice 6 changes the prose that steers the main agent. The repo rule is to test
effects, structure, and references, never wording. So each test here checks:

- Every relative link in slice-loop.md resolves to a file. The link to
  tidy-rubric.md resolves to the new reference.
- Each `tracker.py <operation>` that slice-loop.md names is a real operation
  of the tracker command line. insert-slice and add-findings-epic are two of them.

Run this file alone with: uv run pytest tests/test_slice_loop_tidy_refs.py -q
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent
SHARED_DIR = REPO_ROOT / "shared"
BUILD_DIR = REPO_ROOT / "plugins" / "implement" / "skills" / "build"
SLICE_LOOP_MD = BUILD_DIR / "references" / "slice-loop.md"
TIDY_RUBRIC_MD = BUILD_DIR / "references" / "tidy-rubric.md"

sys.path.insert(0, str(SHARED_DIR))

# A markdown link: [text](target). The target stops at the first space or closing parenthesis.
MD_LINK_RE = re.compile(r"\[[^\]\n]*\]\(([^)\s]+)\)")
# A tracker call in the loop text: tracker.py followed by a space and an operation name.
TRACKER_CALL_RE = re.compile(r"tracker\.py[ \t]+([a-z][a-z-]*)")


def _relative_link_targets(text: str) -> list[str]:
    """Return each relative link target, without its anchor, and without web or in-page links."""
    targets: list[str] = []
    for raw in MD_LINK_RE.findall(text):
        if re.match(r"^[a-z][a-z0-9+.-]*:", raw) or raw.startswith("#") or raw.startswith("/"):
            continue
        targets.append(raw.split("#", 1)[0])
    return targets


def test_slice_loop_links_to_tidy_rubric_and_the_file_exists():
    text = SLICE_LOOP_MD.read_text(encoding="utf-8")
    linked = [target for target in _relative_link_targets(text) if Path(target).name == "tidy-rubric.md"]
    assert linked, f"{SLICE_LOOP_MD}: no relative link names tidy-rubric.md"
    assert TIDY_RUBRIC_MD.is_file(), f"{TIDY_RUBRIC_MD} does not exist"
    for target in linked:
        resolved = (SLICE_LOOP_MD.parent / target).resolve()
        assert resolved == TIDY_RUBRIC_MD.resolve(), (
            f"the link {target} resolves to {resolved}, not to {TIDY_RUBRIC_MD}"
        )


def test_every_relative_link_in_slice_loop_resolves():
    text = SLICE_LOOP_MD.read_text(encoding="utf-8")
    broken = [
        target
        for target in _relative_link_targets(text)
        if target and not (SLICE_LOOP_MD.parent / target).resolve().exists()
    ]
    assert not broken, f"{SLICE_LOOP_MD}: links that do not resolve: {broken}"


def _tracker_operations_named_by_slice_loop() -> set[str]:
    return set(TRACKER_CALL_RE.findall(SLICE_LOOP_MD.read_text(encoding="utf-8")))


def test_every_tracker_operation_named_by_slice_loop_is_a_real_operation():
    from tracker_port.cli_operations import OPERATIONS

    named = _tracker_operations_named_by_slice_loop()
    assert named, f"{SLICE_LOOP_MD} names no tracker.py operation"
    unknown = sorted(name for name in named if name not in OPERATIONS)
    assert not unknown, f"{SLICE_LOOP_MD} names operations that the tracker does not have: {unknown}"


@pytest.mark.parametrize("operation", ["insert-slice", "add-findings-epic"])
def test_slice_loop_names_the_tidy_routing_operations(operation):
    named = _tracker_operations_named_by_slice_loop()
    assert operation in named, (
        f"{SLICE_LOOP_MD} does not name tracker.py {operation}; it names {sorted(named)}"
    )
