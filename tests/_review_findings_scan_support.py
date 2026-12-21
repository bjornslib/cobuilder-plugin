"""Shared setup for the full-tree scan tests (slice 3 of review-findings-feedback, epic E1).

A case stubs `habit-sensors` on PATH: the stub records its argv and cwd, then prints
the payload the case wrote. This module builds the stubs, the sample repo, and the
payloads, and runs the real CLI as a subprocess. A missing CLI fails on the
exit-code assertion, never on an import error.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

from _review_findings_support import (
    ALPHA, BETA, REVIEW_FINDINGS, habit_issue, load_record, make_repo, structure_finding, structure_record, write_json,
)

ALPHA_TEXT = "import os\nvalue = eval(first)\npass\nother = eval(second)\npass\n"
BETA_TEXT = "def run():\n    try:\n        pass\n    except:\n        pass\n"
EXPECTED_SMELLS = {"unsafe-eval": 2, "empty-block": 2, "bare-except": 1, "duplicated-code": 2}
INCOMPLETE = {"smell": "incomplete-run", "issues": []}
STRUCTURE = structure_record([structure_finding("name-stem-cluster|shared|alpha", "name-stem-cluster", ALPHA)])

# Every stub records its call first, so a test can read the argv and cwd back.
RECORD_CALL = """\
import json, os, sys
with open(os.environ["SCAN_CALL_FILE"], "w") as f:
    json.dump({"argv": sys.argv[1:], "cwd": os.getcwd()}, f)
"""

# The stub that prints the payload the case wrote to OUT_FILE.
STUB = "#!/usr/bin/env python3\n" + RECORD_CALL + """\
with open(OUT_FILE) as f:
    sys.stdout.write(f.read())
"""

# A stub that records its call, then fails with a non-zero exit.
FAILING_STUB = "#!/usr/bin/env python3\n" + RECORD_CALL + """\
sys.stderr.write("stub: simulated failure\\n")
sys.exit(3)
"""

# A stub that records its call, then prints stdout that is not a JSON array.
GARBAGE_STUB = "#!/usr/bin/env python3\n" + RECORD_CALL + """\
sys.stdout.write("this is not a JSON array\\n")
"""

# A stub the OS cannot exec: its shebang sits below the first line, so exec fails
# with ENOEXEC and the scan must fall back to the python the shebang names. The
# coding line lets python run the file despite the non-UTF-8 bytes it holds.
NO_EXEC_STUB = """\
# -*- coding: latin-1 -*-
#!/usr/bin/env python3
"""


def full_payload() -> list:
    """Return a full run: three habit smells and one duplicated-code group with two members."""
    unsafe = [habit_issue(ALPHA, 2, "eval of input"), habit_issue(ALPHA, 4, "eval of input")]
    empty = [habit_issue(ALPHA, 3, "empty block"), habit_issue(ALPHA, 5, "empty block")]
    members = [{"key": p, "details": {"file": p, "startLine": 1, "endLine": 2}} for p in (ALPHA, BETA)]
    return [
        {"smell": "unsafe-eval", "issues": unsafe},
        {"smell": "empty-block", "issues": empty},
        {"smell": "bare-except", "issues": [habit_issue(BETA, 4, "bare except")]},
        {"smell": "duplicated-code", "details": {"lines": 2, "tokens": 20}, "issues": members},
    ]


def sample_repo(tmp_path: Path) -> Path:
    return make_repo(tmp_path, {ALPHA: ALPHA_TEXT, BETA: BETA_TEXT})


def raw_stub(body: str, folder: Path) -> str:
    """Put a habit-sensors stub with the given body in front of PATH. Return the PATH value."""
    bin_dir = folder / "bin"
    bin_dir.mkdir(parents=True)
    tool = bin_dir / "habit-sensors"
    tool.write_text(body, encoding="utf-8")
    tool.chmod(0o755)
    return f"{bin_dir}{os.pathsep}{os.environ.get('PATH', '')}"


def stubbed_path(payload: list, folder: Path) -> str:
    """Put a habit-sensors stub that prints the payload in front of PATH. Return the PATH value."""
    folder.mkdir(parents=True)
    out_file = folder / "payload.json"
    out_file.write_text(json.dumps(payload), encoding="utf-8")
    return raw_stub(f"OUT_FILE = {str(out_file)!r}\n" + STUB, folder)


def non_executable_stub(payload: list, folder: Path) -> str:
    """Put a habit-sensors stub on PATH that the OS cannot exec (its shebang sits
    below the first line) and that holds non-UTF-8 bytes. Return the PATH value."""
    bin_dir = folder / "bin"
    bin_dir.mkdir(parents=True)
    out_file = folder / "payload.json"
    out_file.write_text(json.dumps(payload), encoding="utf-8")
    body = (NO_EXEC_STUB
            + f"OUT_FILE = {str(out_file)!r}\n"
            + RECORD_CALL
            + """\
with open(OUT_FILE) as f:
    sys.stdout.write(f.read())
"""
            + "# trailing bytes: \xff\xfe\n")
    tool = bin_dir / "habit-sensors"
    tool.write_bytes(body.encode("latin-1"))
    tool.chmod(0o755)
    return f"{bin_dir}{os.pathsep}{os.environ.get('PATH', '')}"


def empty_path(tmp_path: Path) -> str:
    folder = tmp_path / "empty-path"
    folder.mkdir()
    return str(folder)


def run_scan(root: Path, work: Path, path_value: str) -> tuple[subprocess.CompletedProcess, Path, Path]:
    """Run `scan` with the given PATH. Return the process, the record path, and the stub's call file."""
    work.mkdir(parents=True, exist_ok=True)
    out, call = work / "habit-scan-all.json", work / "call.json"
    env = {**os.environ, "PATH": path_value, "SCAN_CALL_FILE": str(call)}
    cmd = [sys.executable, str(REVIEW_FINDINGS), "scan", "--repo", str(root), "--out", str(out)]
    return subprocess.run(cmd, capture_output=True, text=True, env=env), out, call


def run_scan_failure(tmp_path: Path, path_value: str) -> tuple[subprocess.CompletedProcess, Path, dict]:
    """Build the sample repo and run `scan` with the given PATH.

    Return the process, the record path, and the record. The caller asserts the
    exit code and the written record, then the record content of the failure."""
    proc, out, _ = run_scan(sample_repo(tmp_path), tmp_path / "work", path_value)
    return proc, out, load_record(out)


def run_join(root: Path, habit: Path, work: Path) -> tuple[subprocess.CompletedProcess, Path]:
    """Run `join` with the habit file and a one-finding structure record. Return the process and record path."""
    work.mkdir(parents=True, exist_ok=True)
    structure_file = write_json(work / "structure-findings.json", STRUCTURE)
    out = work / "review-findings.json"
    cmd = [sys.executable, str(REVIEW_FINDINGS), "join", "--repo", str(root), "--habit", str(habit),
           "--structure", str(structure_file), "--out", str(out)]
    return subprocess.run(cmd, capture_output=True, text=True), out
