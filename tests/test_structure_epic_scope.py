"""Tests for the in_epic_scope fact of shared/structure_evidence.py, slice 3 of E1.

The entry point takes --epic-base <sha>. Each finding of the packet then gets the fact
in_epic_scope. The epic files are the files that differ between the epic base and the
work tree, plus the untracked files. A finding is in scope when its path is an epic file,
or a file that an epic file imports directly. The fact is false for an importer of an
epic file, and for a file two hops away.

Each case builds a git repo in tmp_path. The slice base holds the first commit. An earlier
slice changes some files before the epic base, so those files hold findings but are not
epic files. The epic changes the rest after the epic base.

Run with: uv run pytest tests/test_structure_epic_scope.py -q
"""
from __future__ import annotations

import importlib.util
import json
import subprocess
import sys
from pathlib import Path
from types import ModuleType
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
EVIDENCE_PATH = REPO_ROOT / "shared" / "structure_evidence.py"
COMMIT_OPTIONS = ("-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false")

LIB_BEFORE = "def fetch(key):\n    if not key:\n        raise ValueError('empty key')\n    return key\n"
LIB_AFTER = LIB_BEFORE.replace("ValueError", "KeyError")
MID_BEFORE = "from deep import pick\n\n\ndef relay(key):\n    return pick(key)\n"
MID_AFTER = MID_BEFORE.replace("relay(key)", "relay(key, extra)")
DEEP_BEFORE = (
    "def pick(key):\n"
    "    if not key:\n"
    "        raise ValueError('empty key for the lookup table')\n"
    "    table = load_table(key, region='north', mode='strict')\n"
    "    value = table.get(key, default_value_for_missing_key)\n"
    "    audit_log.record('lookup', key, value, source='deep')\n"
    "    return value\n"
)
DEEP_AFTER = DEEP_BEFORE.replace("ValueError", "KeyError")
CALLER_BEFORE = "from lib import fetch\n\n\ndef load():\n    return fetch('a')\n"
CALLER_AFTER = CALLER_BEFORE.replace("load()", "load(key)").replace("fetch('a')", "fetch(key)")
EPIC_FILE = "from mid import relay\n\n\ndef run(key):\n    return relay(key, 'x')\n"
COPY_OF_DEEP = DEEP_AFTER.replace("def pick", "def pick_copy")


# ---------------------------------------------------------------------------
# Helpers: the entry module, the git repo, the scenario, and the packet
# ---------------------------------------------------------------------------


def _load_evidence() -> ModuleType:
    """Return the entry module. Assert that the file exists first."""
    assert EVIDENCE_PATH.exists(), f"missing {EVIDENCE_PATH}"
    spec = importlib.util.spec_from_file_location("structure_evidence_epic_scope", EVIDENCE_PATH)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def _git(repo: Path, *args: str) -> str:
    result = subprocess.run(
        ["git", "-C", str(repo), *args], check=True, capture_output=True, text=True
    )
    return result.stdout.strip()


def _new_repo(tmp_path: Path) -> Path:
    """Return an empty repo with main as its HEAD branch."""
    repo = tmp_path / "repo"
    repo.mkdir()
    repo = repo.resolve()
    _git(repo, "init", "-q")
    _git(repo, "symbolic-ref", "HEAD", "refs/heads/main")
    return repo


def _write(repo: Path, rel: str, text: str) -> None:
    target = repo / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(text, encoding="utf-8")


def _commit(repo: Path, files: dict[str, str], message: str) -> str:
    """Write each file, commit all of them, and return the sha of the new commit."""
    for rel, text in files.items():
        _write(repo, rel, text)
    _git(repo, "add", "-A")
    _git(repo, *COMMIT_OPTIONS, "commit", "-q", "-m", message)
    return _git(repo, "rev-parse", "HEAD")


def _scope_repo(tmp_path: Path) -> tuple[Path, str, str]:
    """Return the repo, the slice base, and the epic base of the scope scenario.

    The slice base holds four files: lib, mid, deep, and caller. The earlier slice changes
    all four before the epic base. The epic then changes lib, and it adds two untracked
    files: epic_new imports mid, and copy_of_deep repeats the block of deep.
    """
    repo = _new_repo(tmp_path)
    base = _commit(repo, {
        "lib.py": LIB_BEFORE,
        "mid.py": MID_BEFORE,
        "deep.py": DEEP_BEFORE,
        "caller.py": CALLER_BEFORE,
    }, "slice base")
    epic = _commit(repo, {
        "lib.py": LIB_AFTER,
        "mid.py": MID_AFTER,
        "deep.py": DEEP_AFTER,
        "caller.py": CALLER_AFTER,
    }, "earlier slice, before the epic base")
    _write(repo, "lib.py", LIB_AFTER + "# epic note\n")
    _write(repo, "epic_new.py", EPIC_FILE)
    _write(repo, "copy_of_deep.py", COPY_OF_DEEP)
    return repo, base, epic


def _read_packet(path: Path) -> dict[str, Any]:
    """Return the packet that the script wrote to path. Fail with an assertion when there is none."""
    assert path.is_file(), f"no packet file at {path}"
    packet = json.loads(path.read_text(encoding="utf-8"))
    assert isinstance(packet, dict), "the packet file holds no JSON object"
    return packet


def _run_main(argv: list[str]) -> int:
    """Run the entry point in process and return its exit code."""
    main = getattr(_load_evidence(), "main")
    try:
        code = main(argv)
    except SystemExit as error:
        code = error.code
    assert isinstance(code, int), f"main ended with {code!r}, not an exit code"
    return code


def _epic_packet(tmp_path: Path, monkeypatch: Any, repo: Path, base: str, epic: str) -> dict[str, Any]:
    """Return the packet that the script writes with --epic-base, in the repo."""
    out = tmp_path / "packet.json"
    monkeypatch.chdir(repo)
    code = _run_main(["--base", base, "--epic-base", epic, "--out", str(out)])
    assert code == 0, f"--epic-base gives exit code {code}, not 0"
    return _read_packet(out)


def _flag(packet: dict[str, Any], path: str) -> Any:
    """Return the in_epic_scope fact of the one finding on path.

    Fail with an assertion when the packet has no such finding, or when the fact is missing.
    """
    found = [item for item in packet["findings"] if item.get("path") == path]
    assert len(found) == 1, f"expected one finding on {path}, got {found}"
    assert "in_epic_scope" in found[0], f"no in_epic_scope fact on the finding of {path}: {found[0]}"
    return found[0]["in_epic_scope"]


# ---------------------------------------------------------------------------
# Cases: each class of file, and the packet without the option
# ---------------------------------------------------------------------------


def test_a_created_file_and_a_changed_file_of_the_epic_are_in_scope(tmp_path, monkeypatch):
    repo, base, epic = _scope_repo(tmp_path)
    packet = _epic_packet(tmp_path, monkeypatch, repo, base, epic)
    assert _flag(packet, "copy_of_deep.py") is True, "a file the epic created is in scope"
    assert _flag(packet, "lib.py") is True, "a file the epic changed is in scope"


def test_a_file_that_an_epic_file_imports_directly_is_in_scope(tmp_path, monkeypatch):
    repo, base, epic = _scope_repo(tmp_path)
    packet = _epic_packet(tmp_path, monkeypatch, repo, base, epic)
    assert _flag(packet, "mid.py") is True, "epic_new.py imports mid.py directly"


def test_a_file_that_imports_an_epic_file_is_out_of_scope(tmp_path, monkeypatch):
    repo, base, epic = _scope_repo(tmp_path)
    packet = _epic_packet(tmp_path, monkeypatch, repo, base, epic)
    assert _flag(packet, "caller.py") is False, "caller.py imports lib.py, which is an epic file"


def test_a_file_two_hops_from_an_epic_file_is_out_of_scope(tmp_path, monkeypatch):
    repo, base, epic = _scope_repo(tmp_path)
    packet = _epic_packet(tmp_path, monkeypatch, repo, base, epic)
    assert _flag(packet, "deep.py") is False, "deep.py is imported by mid.py, two hops from epic_new.py"


def test_without_epic_base_no_finding_has_the_fact(tmp_path, monkeypatch):
    repo, base, _epic = _scope_repo(tmp_path)
    out = tmp_path / "packet.json"
    monkeypatch.chdir(repo)
    assert _run_main(["--base", base, "--out", str(out)]) == 0
    findings = _read_packet(out)["findings"]
    assert findings, "the scenario must give findings, or the check proves nothing"
    tagged = [item for item in findings if "in_epic_scope" in item]
    assert tagged == [], f"without --epic-base no finding holds the fact: {tagged}"
