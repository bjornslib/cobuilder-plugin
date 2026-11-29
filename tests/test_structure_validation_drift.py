"""Tests for validation drift, slice 4 of structure-tidy-step (E1).

A public function or method that loses an input check gives one guard-removed event, of
class input. The check is an if-raise guard, an assert, or an isinstance check. The packet
turns the event into a validation-drift finding that names the symbol. An unchanged guard,
an added guard, and a private function give no guard event.

The unit cases use source strings. The packet cases use a scratch git repo in tmp_path.
No case reads the .cobuilder folder.

Run with: uv run pytest tests/test_structure_validation_drift.py -q
"""
from __future__ import annotations

import importlib.util
import subprocess
import sys
from pathlib import Path
from types import ModuleType
from typing import Any

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent
DRIFT_PATH = REPO_ROOT / "shared" / "structure" / "drift.py"
EVIDENCE_PATH = REPO_ROOT / "shared" / "structure_evidence.py"
COMMIT_OPTIONS = ("-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false")

IF_RAISE_BEFORE = "def f(key):\n    if not key:\n        raise ValueError('empty key')\n    return key\n"
IF_RAISE_AFTER = "def f(key):\n    return key\n"
ASSERT_BEFORE = "def f(key):\n    assert key is not None, 'key'\n    return key\n"
ASSERT_AFTER = "def f(key):\n    return key\n"
ISINSTANCE_BEFORE = (
    "def f(key):\n    if not isinstance(key, str):\n        raise TypeError('key')\n    return key\n"
)
ISINSTANCE_AFTER = "def f(key):\n    if key is None:\n        raise TypeError('key')\n    return key\n"
CHANGED_AFTER = "def f(key):\n    if key is None:\n        raise ValueError('key')\n    return key\n"
CHANGED_BEFORE = "def f(key):\n    if not key:\n        raise ValueError('key')\n    return key\n"
METHOD_BEFORE = (
    "class Client:\n    def fetch(self, key):\n"
    "        if not key:\n            raise ValueError('key')\n        return key\n"
)
METHOD_AFTER = "class Client:\n    def fetch(self, key):\n        return key\n"
RAISE_BEFORE = "def f(key):\n    if not key:\n        raise ValueError('key')\n    return key\n"
RAISE_AFTER = RAISE_BEFORE.replace("ValueError", "KeyError")
PACKET_BEFORE = "def fetch(key):\n    assert key is not None, 'key'\n    return key\n"
PACKET_AFTER = "def fetch(key):\n    return key\n"
PACKET_UNCHANGED = "def fetch(key):\n    assert key is not None, 'key'\n    return key or None\n"


def _load(path: Path, name: str) -> ModuleType:
    """Return a module loaded from a file. Assert that the file exists first."""
    assert path.exists(), f"missing {path}"
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def _api(module: ModuleType, name: str) -> Any:
    """Return a public name of a module. Fail with an assertion when there is none."""
    assert hasattr(module, name), f"{module.__name__} has no public name {name!r} yet"
    return getattr(module, name)


def _surface(source: str) -> dict[str, Any]:
    """Return the public surface of a source, keyed by symbol name."""
    module = _load(DRIFT_PATH, "structure_drift_validation")
    return _api(module, "public_surface")(source)


def _guards(source: str) -> Any:
    """Return the guards field of the function f of a source."""
    symbol = _surface(source).get("f")
    assert symbol is not None, f"the surface has no f: {source!r}"
    assert hasattr(symbol, "guards"), "the surface has no guards field yet"
    return symbol.guards


def _events(before: str, after: str) -> list[Any]:
    """Return the drift events between two sources."""
    module = _load(DRIFT_PATH, "structure_drift_validation")
    surface = _api(module, "public_surface")
    return _api(module, "drift_events")(surface(before), surface(after))


def _guard_events(before: str, after: str) -> list[dict[str, Any]]:
    """Return the guard-removed events between two sources."""
    return [event for event in _events(before, after) if event.get("kind") == "guard-removed"]


def _git(repo: Path, *args: str) -> str:
    done = subprocess.run(["git", "-C", str(repo), *args], check=True, capture_output=True, text=True)
    return done.stdout.strip()


def _commit(repo: Path, files: dict[str, str], message: str) -> str:
    """Write each file, commit all of them, and return the sha of the new commit."""
    for rel, text in files.items():
        (repo / rel).write_text(text, encoding="utf-8")
    _git(repo, "add", "-A")
    _git(repo, *COMMIT_OPTIONS, "commit", "-q", "-m", message)
    return _git(repo, "rev-parse", "HEAD")


def _packet(repo: Path, base: str) -> dict[str, Any]:
    """Return the evidence packet of the slice diff from base to the work tree."""
    module = _load(EVIDENCE_PATH, "structure_evidence_validation")
    packet = _api(module, "build_packet")(repo, base)
    assert isinstance(packet, dict), f"build_packet gives {type(packet).__name__}, not a dict"
    return packet


def _validation(packet: dict[str, Any]) -> list[dict[str, Any]]:
    """Return the validation-drift findings of a packet."""
    findings = packet.get("findings")
    assert isinstance(findings, list), f"the findings are not a list: {findings!r}"
    return [item for item in findings if isinstance(item, dict) and item.get("signal") == "validation-drift"]


@pytest.mark.parametrize(
    ("before", "after"),
    [
        pytest.param(IF_RAISE_BEFORE, IF_RAISE_AFTER, id="if-raise"),
        pytest.param(ASSERT_BEFORE, ASSERT_AFTER, id="assert"),
        pytest.param(ISINSTANCE_BEFORE, ISINSTANCE_AFTER, id="isinstance"),
    ],
)
def test_each_guard_kind_removed_gives_one_guard_removed_event(before, after):
    events = _guard_events(before, after)
    assert len(events) == 1, f"expected one guard-removed event, got {events}"
    assert events[0].get("symbol") == "f", f"the event names {events[0].get('symbol')!r}"
    assert events[0].get("class") == "input", f"the class is {events[0].get('class')!r}"


def test_the_surface_holds_the_guard_text_of_each_kind():
    assert isinstance(_guards(IF_RAISE_BEFORE), frozenset), "guards is not a frozenset"
    assert "not key" in _guards(IF_RAISE_BEFORE), f"if-raise guard missing: {_guards(IF_RAISE_BEFORE)}"
    assert "key is not None" in _guards(ASSERT_BEFORE), f"assert guard missing: {_guards(ASSERT_BEFORE)}"
    texts = _guards(ISINSTANCE_BEFORE)
    assert any("isinstance(key, str)" in text for text in texts), f"isinstance guard missing: {texts}"


def test_a_changed_guard_counts_as_a_removed_old_guard():
    events = _guard_events(CHANGED_BEFORE, CHANGED_AFTER)
    assert len(events) == 1, f"expected one guard-removed event for the old guard, got {events}"
    assert events[0].get("symbol") == "f", f"the event names {events[0].get('symbol')!r}"


def test_a_removed_guard_of_a_public_method_names_the_method():
    events = _guard_events(METHOD_BEFORE, METHOD_AFTER)
    symbols = [event.get("symbol") for event in events]
    assert symbols == ["Client.fetch"], f"expected Client.fetch, got {symbols}"


def test_an_added_guard_gives_no_guard_event():
    assert _guard_events(IF_RAISE_AFTER, IF_RAISE_BEFORE) == []


def test_an_unchanged_guard_gives_no_event():
    assert _events(IF_RAISE_BEFORE, IF_RAISE_BEFORE) == []
    assert _events(ASSERT_BEFORE, ASSERT_BEFORE) == []


def test_a_private_function_with_a_removed_guard_gives_no_event():
    before = ASSERT_BEFORE.replace("def f", "def _f")
    after = ASSERT_AFTER.replace("def f", "def _f")
    assert _events(before, after) == []


def test_a_changed_raise_still_gives_its_raises_event_and_no_guard_event():
    kinds = sorted(event.get("kind") for event in _events(RAISE_BEFORE, RAISE_AFTER))
    assert kinds == ["raises-changed"], f"got {kinds}"


def test_the_packet_gives_a_validation_drift_finding_that_names_the_symbol(tmp_path):
    repo = (tmp_path / "repo").resolve()
    repo.mkdir()
    _git(repo, "init", "-q")
    base = _commit(repo, {"lib.py": PACKET_BEFORE}, "base")
    (repo / "lib.py").write_text(PACKET_AFTER, encoding="utf-8")
    findings = _validation(_packet(repo, base))
    assert len(findings) == 1, f"expected one validation-drift finding, got {findings}"
    assert findings[0].get("path") == "lib.py", f"the path is {findings[0].get('path')!r}"
    facts = findings[0].get("facts")
    assert isinstance(facts, dict), f"the facts are not a dict: {facts!r}"
    assert facts.get("symbol") == "fetch", f"the symbol is {facts.get('symbol')!r}"
    assert facts.get("kind") == "guard-removed", f"the kind is {facts.get('kind')!r}"


def test_the_packet_gives_no_validation_drift_for_an_unchanged_guard(tmp_path):
    repo = (tmp_path / "repo").resolve()
    repo.mkdir()
    _git(repo, "init", "-q")
    base = _commit(repo, {"lib.py": PACKET_BEFORE}, "base")
    (repo / "lib.py").write_text(PACKET_UNCHANGED, encoding="utf-8")
    assert _validation(_packet(repo, base)) == []
