"""The studio keepalive, with a fake ssh and a fake caffeinate on PATH."""

import os
import subprocess
import threading
import time
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[2] / "tools" / "studio_keepalive.sh"


def fake(bin_dir: Path, name: str, body: str) -> Path:
    log = bin_dir / f"{name}.log"
    path = bin_dir / name
    path.write_text(f'#!/usr/bin/env bash\necho "$*" >>"{log}"\n{body}\n')
    path.chmod(0o755)
    return log


def watched(seconds: float) -> subprocess.Popen:
    """A process for the keepalive to follow. It is reaped when it ends, so that it does not stay as a zombie."""
    process = subprocess.Popen(["sleep", str(seconds)])
    threading.Thread(target=process.wait, daemon=True).start()
    return process


def run(bin_dir: Path, pid: int, cap: int) -> float:
    env = {**os.environ, "PATH": f"{bin_dir}:{os.environ['PATH']}", "KEEPALIVE_PAUSE": "0.1"}
    start = time.monotonic()
    subprocess.run([str(SCRIPT), str(pid), str(cap)], env=env, check=True, timeout=30)
    return time.monotonic() - start


def calls(log: Path) -> list[str]:
    return log.read_text().splitlines() if log.exists() else []


def test_holds_a_session_while_the_process_runs_and_ends_with_it(tmp_path):
    ssh = fake(tmp_path, "ssh", "sleep 0.2")
    fake(tmp_path, "caffeinate", "exit 0")
    took = run(tmp_path, watched(1).pid, cap=60)
    assert 1 <= took < 5
    assert calls(ssh) and all("lightning" in line and "ServerAliveInterval" in line for line in calls(ssh))


def test_opens_the_session_again_when_it_drops(tmp_path):
    ssh = fake(tmp_path, "ssh", "exit 255")
    fake(tmp_path, "caffeinate", "exit 0")
    run(tmp_path, watched(1.5).pid, cap=60)
    assert len(calls(ssh)) >= 3


def test_gives_up_after_the_time_cap_while_the_process_still_runs(tmp_path):
    fake(tmp_path, "ssh", "sleep 0.2")
    fake(tmp_path, "caffeinate", "exit 0")
    host = watched(20)
    try:
        assert run(tmp_path, host.pid, cap=2) < 6
    finally:
        host.kill()


def test_keeps_the_mac_from_sleep_for_as_long_as_it_runs(tmp_path):
    fake(tmp_path, "ssh", "sleep 0.2")
    caffeinate = fake(tmp_path, "caffeinate", "exit 0")
    run(tmp_path, watched(0.5).pid, cap=60)
    [line] = calls(caffeinate)
    assert line.startswith("-is -w ")
