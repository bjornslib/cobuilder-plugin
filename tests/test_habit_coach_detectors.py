"""Tests for E1 slice 8: habit_coach.py --check reports missing habit-sensors detectors.

A clone with no node_modules makes habit-sensors skip some detectors. The
check must name each missing detector and the fix, and it must not print
"coaching works" for such a run. Each test puts stub habit-hooks and
habit-sensors binaries first on PATH, so no real tool runs.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
HABIT_COACH_PATH = REPO_ROOT / "plugins" / "implement" / "scripts" / "habit_coach.py"

NODE_DETECTORS = ("eslint", "knip", "jscpd", "ts-morph")
PYTHON_DETECTORS = ("deptry",)

NODE_LINES = [
    "habit-sensors: sensor 'eslint' needs the 'eslint' command, which is not installed — install it, or disable the sensor with [sensors.eslint] disabled = true",
    "habit-sensors: sensor 'knip' needs the 'knip' command, which is not installed — install it, or disable the sensor with [sensors.knip] disabled = true",
    "ts-morph is not installed in this project — npm install --save-dev ts-morph",
    "habit-sensors: sensor 'jscpd' needs the 'jscpd' command, which is not installed — install it, or disable the sensor with [sensors.jscpd] disabled = true",
]
PYTHON_LINES = [
    "habit-sensors: sensor 'deptry' needs the 'deptry' command, which is not installed — install it, or disable the sensor with [sensors.deptry] disabled = true",
]
# A failed sensor that is not a missing detector. It must not change the result by itself.
OTHER_LINES = [
    "habit-sensors: sensor 'comment' failed: node '${dir}/comment.cjs' '${files}'",
]


def _init_repo(tmp_path: Path) -> Path:
    repo = tmp_path / "repo"
    repo.mkdir()
    subprocess.run(["git", "-C", str(repo), "init", "-q"], check=True, capture_output=True)
    (repo / "app.py").write_text("x = 1\n", encoding="utf-8")
    subprocess.run(["git", "-C", str(repo), "add", "app.py"], check=True, capture_output=True)
    return repo


def _write_stub(path: Path, stdout: str, stderr: str, code: int) -> None:
    """Write a Python stub that writes stdout and stderr, then exits with code."""
    path.write_text(
        f"#!{sys.executable}\n"
        "import sys\n"
        f"sys.stdout.buffer.write({stdout.encode('utf-8')!r})\n"
        f"sys.stderr.buffer.write({stderr.encode('utf-8')!r})\n"
        f"sys.exit({code})\n",
        encoding="utf-8",
    )
    path.chmod(0o755)


def _make_bin(tmp_path: Path, sensor_lines: list[str]) -> Path:
    """Return a folder with a habit-hooks stub that passes and a habit-sensors stub.

    The habit-sensors stub prints the lines as one incomplete-run group in
    JSON, and it prints the same lines on stderr, as the real tool does.
    """
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    _write_stub(bin_dir / "habit-hooks", "app.py: 1 file scanned, 0 findings\n", "", 0)
    if sensor_lines:
        sensors_out = json.dumps([{"key": "incomplete-run", "content": "\n".join(sensor_lines)}])
        sensors_err = "".join(line + "\n" for line in sensor_lines)
    else:
        sensors_out, sensors_err = "[]", ""
    _write_stub(bin_dir / "habit-sensors", sensors_out + "\n", sensors_err, 0)
    return bin_dir


def _check(tmp_path: Path, sensor_lines: list[str]) -> subprocess.CompletedProcess:
    repo = _init_repo(tmp_path)
    bin_dir = _make_bin(tmp_path, sensor_lines)
    env = dict(os.environ)
    env["PATH"] = f"{bin_dir}{os.pathsep}{os.environ.get('PATH', '')}"
    return subprocess.run(
        [sys.executable, str(HABIT_COACH_PATH), "--check"],
        cwd=str(repo),
        env=env,
        input="",
        capture_output=True,
        text=True,
        timeout=60,
    )


def _detail(proc: subprocess.CompletedProcess) -> str:
    return f"returncode={proc.returncode} stdout={proc.stdout!r} stderr={proc.stderr!r}"


def _failed_lines(stdout: str) -> list[str]:
    return [line for line in stdout.splitlines() if line.startswith("coaching check failed")]


def _names_python_fix(stdout: str) -> bool:
    return "uv sync --dev" in stdout or "uv add --dev ruff deptry" in stdout


# ---------------------------------------------------------------------------
# Node detectors missing
# ---------------------------------------------------------------------------


def test_node_detectors_missing_fails_and_names_each_detector(tmp_path):
    proc = _check(tmp_path, NODE_LINES + OTHER_LINES)

    assert proc.returncode == 1, _detail(proc)
    assert _failed_lines(proc.stdout), f"no 'coaching check failed' line: {_detail(proc)}"
    for name in NODE_DETECTORS:
        assert name in proc.stdout, f"the check does not name the missing detector {name!r}: {_detail(proc)}"


def test_node_detectors_missing_names_npm_ci_as_the_fix(tmp_path):
    proc = _check(tmp_path, NODE_LINES + OTHER_LINES)

    assert "npm ci" in proc.stdout, f"the check does not name 'npm ci' as the fix: {_detail(proc)}"


def test_node_detectors_missing_does_not_print_coaching_works(tmp_path):
    proc = _check(tmp_path, NODE_LINES + OTHER_LINES)

    assert "coaching works" not in proc.stdout, _detail(proc)


def test_node_detectors_missing_names_no_python_fix(tmp_path):
    proc = _check(tmp_path, NODE_LINES + OTHER_LINES)

    assert "deptry" not in proc.stdout, f"the check names deptry, which is not missing: {_detail(proc)}"
    assert not _names_python_fix(proc.stdout), f"the check names a Python fix for node-only gaps: {_detail(proc)}"


# ---------------------------------------------------------------------------
# deptry missing
# ---------------------------------------------------------------------------


def test_deptry_missing_fails_and_names_deptry(tmp_path):
    proc = _check(tmp_path, PYTHON_LINES + OTHER_LINES)

    assert proc.returncode == 1, _detail(proc)
    assert _failed_lines(proc.stdout), f"no 'coaching check failed' line: {_detail(proc)}"
    assert "deptry" in proc.stdout, f"the check does not name the missing detector 'deptry': {_detail(proc)}"


def test_deptry_missing_names_the_python_dev_install_as_the_fix(tmp_path):
    proc = _check(tmp_path, PYTHON_LINES + OTHER_LINES)

    assert _names_python_fix(proc.stdout), (
        f"the check does not name the Python dev install ('uv sync --dev' or "
        f"'uv add --dev ruff deptry') as the fix: {_detail(proc)}"
    )


def test_deptry_missing_names_no_node_fix(tmp_path):
    proc = _check(tmp_path, PYTHON_LINES + OTHER_LINES)

    assert "npm ci" not in proc.stdout, f"the check names 'npm ci' for a Python-only gap: {_detail(proc)}"


# ---------------------------------------------------------------------------
# Both kinds missing
# ---------------------------------------------------------------------------


def test_node_and_deptry_missing_names_every_detector_and_both_fixes(tmp_path):
    proc = _check(tmp_path, NODE_LINES + PYTHON_LINES + OTHER_LINES)

    assert proc.returncode == 1, _detail(proc)
    assert _failed_lines(proc.stdout), f"no 'coaching check failed' line: {_detail(proc)}"
    for name in NODE_DETECTORS + PYTHON_DETECTORS:
        assert name in proc.stdout, f"the check does not name the missing detector {name!r}: {_detail(proc)}"
    assert "npm ci" in proc.stdout, f"the check does not name 'npm ci': {_detail(proc)}"
    assert _names_python_fix(proc.stdout), f"the check does not name the Python dev install: {_detail(proc)}"


# ---------------------------------------------------------------------------
# Clean run
# ---------------------------------------------------------------------------


def test_clean_sensor_run_exits_zero_and_prints_coaching_works(tmp_path):
    proc = _check(tmp_path, [])

    assert proc.returncode == 0, _detail(proc)
    assert proc.stdout.startswith("coaching works"), _detail(proc)
    assert not _failed_lines(proc.stdout), _detail(proc)
