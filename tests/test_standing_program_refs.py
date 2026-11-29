"""Reference and effect guards for the standing program (structure-tidy-step/E1, slice 9).

Slice 9 adds shared/standing-program.md and links it from two reference files.
The repo rule is to test effects, structure, and references, never wording. So each test here checks:

- shared/standing-program.md holds one fenced json block. The block is a goal.json
  that build_index.project_goal accepts.
- structure-review.md and slice-loop.md link to standing-program.md through the
  plugin's shared symlink, plugins/<plugin>/shared/standing-program.md.
- Each tracker.py operation that these files name is a real operation of the
  tracker command line. add-findings-epic is one of them.

Run this file alone with: uv run pytest tests/test_standing_program_refs.py -q
"""
from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent
SHARED_DIR = REPO_ROOT / "shared"
STANDING_MD = SHARED_DIR / "standing-program.md"
STANDING_NAME = "codebase-quality-and-cohesion"
STANDING_GOAL_REL = Path("docs/architecture/designs") / STANDING_NAME / "goal.json"
STRUCTURE_REVIEW_MD = (
    REPO_ROOT / "plugins" / "architect" / "skills" / "architecture" / "references" / "structure-review.md"
)
SLICE_LOOP_MD = REPO_ROOT / "plugins" / "implement" / "skills" / "build" / "references" / "slice-loop.md"

sys.path.insert(0, str(SHARED_DIR))

import build_index  # noqa: E402

# A line that opens a json fence, and the block up to its closing fence.
JSON_OPEN_RE = re.compile(r"^```json[ \t]*$", re.MULTILINE)
JSON_BLOCK_RE = re.compile(r"^```json[ \t]*\n(.*?)\n```[ \t]*$", re.DOTALL | re.MULTILINE)
# A markdown link: [text](target). The target stops at the first space or closing parenthesis.
MD_LINK_RE = re.compile(r"\[[^\]\n]*\]\(([^)\s]+)\)")
# A tracker call: tracker.py followed by an operation name. The closing quote of a shell path is allowed.
TRACKER_CALL_RE = re.compile(r"tracker\.py\"?[ \t]+([a-z][a-z-]*)")


def _read(path: Path) -> str:
    assert path.is_file(), f"{path} does not exist"
    return path.read_text(encoding="utf-8")


def _relative_link_targets(text: str) -> list[str]:
    """Return each relative link target, without its anchor, and without web or in-page links."""
    targets: list[str] = []
    for raw in MD_LINK_RE.findall(text):
        if re.match(r"^[a-z][a-z0-9+.-]*:", raw) or raw.startswith(("#", "/")):
            continue
        targets.append(raw.split("#", 1)[0])
    return targets


def _standing_goal() -> dict:
    text = _read(STANDING_MD)
    opens = JSON_OPEN_RE.findall(text)
    assert len(opens) == 1, f"{STANDING_MD} holds {len(opens)} json fences, not 1"
    block = JSON_BLOCK_RE.search(text)
    assert block, f"{STANDING_MD}: the json fence has no closing fence"
    try:
        goal = json.loads(block.group(1))
    except json.JSONDecodeError as exc:
        raise AssertionError(f"{STANDING_MD}: the json block does not parse: {exc}") from exc
    assert isinstance(goal, dict), f"{STANDING_MD}: the json block is not an object"
    return goal


def test_standing_program_has_one_json_block_that_parses():
    goal = _standing_goal()
    assert goal, f"{STANDING_MD}: the json block is empty"


def test_standing_program_goal_names_the_standing_program():
    goal = _standing_goal()
    assert goal.get("name") == STANDING_NAME, f"goal name is {goal.get('name')!r}, not {STANDING_NAME!r}"


@pytest.mark.parametrize("key", ["title", "outcome", "done_when", "abort_if", "epics"])
def test_standing_program_goal_has_key(key):
    goal = _standing_goal()
    assert key in goal, f"the standing goal has no {key!r} key; it has {sorted(goal)}"


@pytest.mark.parametrize("key", ["done_when", "abort_if", "epics"])
def test_standing_program_goal_list_keys_are_lists(key):
    goal = _standing_goal()
    assert isinstance(goal.get(key), list), f"the standing goal {key!r} is {type(goal.get(key)).__name__}, not a list"


def test_build_index_accepts_the_standing_goal():
    goal = _standing_goal()
    projected, failures = build_index.project_goal(goal, STANDING_GOAL_REL)
    assert failures == [], f"build_index rejects the standing goal: {failures}"
    assert projected is not None, "build_index returns no projection for the standing goal"


@pytest.mark.parametrize("plugin, ref", [("architect", STRUCTURE_REVIEW_MD), ("implement", SLICE_LOOP_MD)])
def test_reference_links_to_standing_program_through_plugin_shared(plugin, ref):
    text = _read(ref)
    links = [t for t in _relative_link_targets(text) if Path(t).name == "standing-program.md"]
    assert links, f"{ref} has no relative link to standing-program.md"

    plugin_shared = REPO_ROOT / "plugins" / plugin / "shared"
    expected = plugin_shared / "standing-program.md"
    assert plugin_shared.is_symlink(), f"{plugin_shared} is not the shared symlink of the plugin"
    assert expected.is_file(), f"{expected} does not resolve to a file"
    for target in links:
        # normpath resolves the link text without following the symlink of the plugin shared folder.
        lexical = Path(os.path.normpath(ref.parent / target))
        assert lexical == expected, f"the link {target} resolves to {lexical}, not to {expected}"


def _tracker_operations(text: str) -> set[str]:
    return set(TRACKER_CALL_RE.findall(text))


def test_standing_program_names_only_real_tracker_operations():
    from tracker_port.cli_operations import OPERATIONS

    named = _tracker_operations(_read(STANDING_MD))
    assert named, f"{STANDING_MD} names no tracker.py operation"
    unknown = sorted(name for name in named if name not in OPERATIONS)
    assert not unknown, f"{STANDING_MD} names operations that the tracker does not have: {unknown}"


def test_structure_review_names_only_real_tracker_operations():
    from tracker_port.cli_operations import OPERATIONS

    named = _tracker_operations(_read(STRUCTURE_REVIEW_MD))
    assert named, f"{STRUCTURE_REVIEW_MD} names no tracker.py operation"
    unknown = sorted(name for name in named if name not in OPERATIONS)
    assert not unknown, f"{STRUCTURE_REVIEW_MD} names operations that the tracker does not have: {unknown}"


@pytest.mark.parametrize("operation", ["add-findings-epic", "set-program-stage"])
def test_standing_program_names_the_findings_epic_operations(operation):
    named = _tracker_operations(_read(STANDING_MD))
    assert operation in named, f"{STANDING_MD} does not name tracker.py {operation}; it names {sorted(named)}"


def test_structure_review_routes_debt_through_add_findings_epic():
    named = _tracker_operations(_read(STRUCTURE_REVIEW_MD))
    assert "add-findings-epic" in named, (
        f"{STRUCTURE_REVIEW_MD} does not name tracker.py add-findings-epic; it names {sorted(named)}"
    )
