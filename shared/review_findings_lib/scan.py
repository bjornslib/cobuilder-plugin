"""Run `habit-sensors --all` and build the full-tree habit record.

The record has the shape of the habit-smells record from habit_smells.py, with
`scope` set to `all`, so the join reads it as its habit source. The tool file
may carry its shebang below the first line. Then the python that the shebang
names runs the file, as habit_smells.py does. Standard library only.
"""
from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

TOOL = "habit-sensors"
SCOPE = "all"
SENTINEL_SMELL = "incomplete-run"
TIMEOUT_SECONDS = 600
SHEBANG_LINES = 5
TAIL_CHARS = 200


def _unavailable(reason: str) -> dict:
    return {"tool": TOOL, "scope": SCOPE, "available": False, "available_reason": reason,
            "run_complete": False, "smells": {}, "count_basis": "issues", "findings": []}


def _stated_interpreter(tool_path: str) -> str | None:
    """Return the python that the tool's shebang names, read from its first few lines."""
    try:
        with open(tool_path, encoding="utf-8", errors="replace") as handle:
            for _ in range(SHEBANG_LINES):
                line = handle.readline()
                if not line:
                    return None
                if line.startswith("#!") and "python" in line:
                    name = line[2:].split()[-1].split("/")[-1]
                    return shutil.which(name) or name
    except OSError:
        return None
    return None


def _run(tool_path: str, root: Path) -> subprocess.CompletedProcess:
    """Run the tool with `--all` in root. A file that does not exec runs with its shebang's python."""
    cmd = [tool_path, "--all"]
    options = {"capture_output": True, "text": True, "timeout": TIMEOUT_SECONDS, "cwd": root}
    try:
        return subprocess.run(cmd, **options)
    except OSError:
        interpreter = _stated_interpreter(tool_path)
        if interpreter is None:
            raise
        return subprocess.run([interpreter, *cmd], **options)


def _payload(stdout: str) -> list | None:
    try:
        payload = json.loads(stdout)
    except (ValueError, TypeError):
        return None
    return payload if isinstance(payload, list) else None


def _smells(payload: list) -> tuple[dict, bool]:
    """Return the member-location count per smell, and whether the run completed. The incomplete-run group is never a smell."""
    smells: dict[str, int] = {}
    complete = True
    for group in payload:
        if not isinstance(group, dict):
            continue
        smell = group.get("smell")
        if smell == SENTINEL_SMELL:
            complete = False
        elif isinstance(smell, str):
            smells[smell] = smells.get(smell, 0) + len(group.get("issues") or [])
    return smells, complete


def _failure_reason(proc: subprocess.CompletedProcess) -> str:
    if proc.returncode != 0:
        tail = (proc.stderr or proc.stdout or "").strip()[-TAIL_CHARS:]
        return f"{TOOL} exited {proc.returncode}: {tail}"
    return f"{TOOL} printed no JSON findings array"


def scan_all(root: Path) -> dict:
    """Return the full-tree habit record for the repo at root. A missing or failing tool gives available false."""
    tool_path = shutil.which(TOOL)
    if tool_path is None:
        return _unavailable(f"{TOOL} not found on PATH")
    try:
        proc = _run(tool_path, root)
    except (OSError, subprocess.SubprocessError) as err:
        return _unavailable(f"{TOOL} failed to run: {err}")
    payload = _payload(proc.stdout)
    if proc.returncode != 0 or payload is None:
        return _unavailable(_failure_reason(proc))
    smells, complete = _smells(payload)
    return {"tool": TOOL, "scope": SCOPE, "available": True, "run_complete": complete,
            "smells": smells, "count_basis": "issues", "findings": payload}
