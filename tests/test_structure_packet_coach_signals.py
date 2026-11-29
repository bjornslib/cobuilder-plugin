"""Tests for the coach signals of added files in shared/structure_evidence.py, slice 11 of E1.

On a slice diff, the packet reports the crowded-folder, name-stem-cluster, and generic-name
findings of each file that the slice added. The findings use the same keys as the coach, so
the key of a crowded folder reads crowded-folder|<folder>. A file that the slice only edits,
or does not touch, gets none of these findings.

With --epic-base, each of these findings gets the fact in_epic_scope, as the other findings do.

Each case builds a git repo in tmp_path. The repo holds a small folder_limit in its config
file, so the folder fixtures stay small. The script runs with its cwd set to that repo.

Run with: uv run pytest tests/test_structure_packet_coach_signals.py -q
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
EVIDENCE_PATH = REPO_ROOT / "shared" / "structure_evidence.py"
COMMIT_OPTIONS = ("-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false")
CONFIG_PATH = ".cobuilder/structure-signals.json"
LIMIT_CONFIG = '{"folder_limit": 3}\n'
FOLDER = "pkg"
# Three code files with three different first tokens. The folder holds three files, the limit.
AT_LIMIT = {f"{FOLDER}/{name}.py": f"VALUE = '{name}'\n" for name in ("amber", "birch", "cedar")}
CODE = "VALUE = 1\n"


# ---------------------------------------------------------------------------
# Helpers: the git repo, the commits, the script run, and the packet findings
# ---------------------------------------------------------------------------


def _git(repo: Path, *args: str) -> str:
    """Return the output of one git command run in repo."""
    result = subprocess.run(
        ["git", "-C", str(repo), *args], check=True, capture_output=True, text=True
    )
    return result.stdout.strip()


def _new_repo(tmp_path: Path) -> Path:
    """Return an empty repo whose HEAD names main."""
    repo = (tmp_path / "repo").resolve()
    repo.mkdir()
    _git(repo, "init", "-q")
    _git(repo, "symbolic-ref", "HEAD", "refs/heads/main")
    return repo


def _commit(repo: Path, files: dict[str, str]) -> str:
    """Write each file, commit all of them, and return the sha of the commit."""
    for rel, text in files.items():
        (repo / rel).parent.mkdir(parents=True, exist_ok=True)
        (repo / rel).write_text(text, encoding="utf-8")
    _git(repo, "add", "-A")
    subprocess.run(
        ["git", "-C", str(repo), *COMMIT_OPTIONS, "commit", "-q", "-m", "base"],
        check=True, capture_output=True, text=True,
    )
    return _git(repo, "rev-parse", "HEAD")


def _base_repo(tmp_path: Path, files: dict[str, str]) -> tuple[Path, str]:
    """Return a repo with the limit config and the given files committed, and the base sha."""
    repo = _new_repo(tmp_path)
    base = _commit(repo, {CONFIG_PATH: LIMIT_CONFIG, **files})
    return repo, base


def _write(repo: Path, files: dict[str, str]) -> None:
    """Write files into the work tree of repo, with no commit."""
    for rel, text in files.items():
        (repo / rel).parent.mkdir(parents=True, exist_ok=True)
        (repo / rel).write_text(text, encoding="utf-8")


def _run_packet(repo: Path, out: Path, base: str, epic_base: str | None = None) -> dict[str, Any]:
    """Run the script with --base in repo, and return the packet that it writes to out."""
    argv = [sys.executable, str(EVIDENCE_PATH), "--base", base, "--out", str(out)]
    if epic_base is not None:
        argv += ["--epic-base", epic_base]
    result = subprocess.run(
        argv, cwd=repo, capture_output=True, text=True, timeout=300, check=False
    )
    assert result.returncode == 0, f"the script exited {result.returncode}: {result.stderr}"
    assert out.is_file(), f"no packet file at {out}"
    packet = json.loads(out.read_text(encoding="utf-8"))
    assert isinstance(packet, dict), "the packet file holds no JSON object"
    return packet


def _findings(packet: dict[str, Any], signal: str, path: str) -> list[dict[str, Any]]:
    """Return the findings of one signal for one path."""
    return [
        item for item in packet.get("findings", [])
        if item.get("signal") == signal and item.get("path") == path
    ]


def _one_finding(packet: dict[str, Any], signal: str, path: str) -> dict[str, Any]:
    """Return the one finding of a signal for a path. Assert that exactly one exists."""
    matches = _findings(packet, signal, path)
    listed = [(item.get("signal"), item.get("path")) for item in packet.get("findings", [])]
    assert len(matches) == 1, f"expected one {signal} finding for {path}, got {listed}"
    return matches[0]


# ---------------------------------------------------------------------------
# The cases
# ---------------------------------------------------------------------------


def test_added_file_in_folder_at_limit_gives_crowded_folder_with_coach_key(tmp_path: Path) -> None:
    """A slice that adds a file to a folder at the limit gives the crowded-folder key of the coach."""
    repo, base = _base_repo(tmp_path, AT_LIMIT)
    _write(repo, {f"{FOLDER}/delta.py": CODE})

    packet = _run_packet(repo, tmp_path / "packet.json", base)

    finding = _one_finding(packet, "crowded-folder", f"{FOLDER}/delta.py")
    assert finding.get("key") == f"crowded-folder|{FOLDER}", (
        f"the crowded-folder key is {finding.get('key')!r}, not 'crowded-folder|{FOLDER}'"
    )


def test_added_generic_named_file_gives_generic_name_with_coach_key(tmp_path: Path) -> None:
    """A slice that adds a file named utils gives the generic-name finding of the coach."""
    repo, base = _base_repo(tmp_path, {f"{FOLDER}/amber.py": CODE})
    _write(repo, {f"{FOLDER}/utils.py": CODE})

    packet = _run_packet(repo, tmp_path / "packet.json", base)

    finding = _one_finding(packet, "generic-name", f"{FOLDER}/utils.py")
    assert finding.get("key") == f"generic-name|{FOLDER}/utils.py", (
        f"the generic-name key is {finding.get('key')!r}"
    )


def test_added_third_family_member_gives_name_stem_cluster_with_coach_key(tmp_path: Path) -> None:
    """A slice that adds the third file of a name family gives the name-stem-cluster finding."""
    repo, base = _base_repo(tmp_path, {
        f"{FOLDER}/alpha_one.py": CODE,
        f"{FOLDER}/alpha_two.py": CODE,
    })
    _write(repo, {f"{FOLDER}/alpha_three.py": CODE})

    packet = _run_packet(repo, tmp_path / "packet.json", base)

    finding = _one_finding(packet, "name-stem-cluster", f"{FOLDER}/alpha_three.py")
    assert finding.get("key") == f"name-stem-cluster|{FOLDER}|alpha", (
        f"the name-stem-cluster key is {finding.get('key')!r}"
    )


def test_edited_file_in_crowded_folder_gets_no_crowded_finding(tmp_path: Path) -> None:
    """A slice that edits a file in a crowded folder gives no crowded-folder finding for it.

    The slice also adds delta.py to the same folder. The added file gives the positive
    finding, so the check of the edited file runs only once the positive finding exists.
    """
    repo, base = _base_repo(tmp_path, AT_LIMIT)
    _write(repo, {f"{FOLDER}/amber.py": "VALUE = 'changed'\n", f"{FOLDER}/delta.py": CODE})

    packet = _run_packet(repo, tmp_path / "packet.json", base)

    _one_finding(packet, "crowded-folder", f"{FOLDER}/delta.py")
    edited = _findings(packet, "crowded-folder", f"{FOLDER}/amber.py")
    assert edited == [], f"the edited file got a crowded-folder finding: {edited}"


def test_epic_scope_fact_marks_crowded_folder_finding_of_added_file(tmp_path: Path) -> None:
    """With --epic-base, the crowded-folder finding of an epic file has in_epic_scope true."""
    repo, base = _base_repo(tmp_path, AT_LIMIT)
    _write(repo, {f"{FOLDER}/delta.py": CODE})

    packet = _run_packet(repo, tmp_path / "packet.json", base, epic_base=base)

    finding = _one_finding(packet, "crowded-folder", f"{FOLDER}/delta.py")
    assert finding.get("in_epic_scope") is True, (
        f"the crowded-folder finding has in_epic_scope {finding.get('in_epic_scope')!r}"
    )
