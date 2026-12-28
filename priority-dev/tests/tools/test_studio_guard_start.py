"""The guard session that on_start.sh makes: a fake tmux keeps the command, and the test runs it."""

import shutil
import signal
import subprocess
from pathlib import Path

import pytest
from idle_guard_support import STUDIO, TOOLS, run_group, stand_in, stand_ins
from studio_start_support import Studio, new_studio

# One file for each call, with NUL between the arguments. No older session exists, so kill-session fails.
TMUX = """mkdir -p "$HOME/tmux"
printf '%s\\0' "$@" >"$HOME/tmux/$(printf '%03d' "$(ls "$HOME/tmux" | wc -l)")"
[ "$1" != kill-session ]"""


@pytest.fixture
def studio(tmp_path: Path) -> Studio:
    studio = new_studio(tmp_path)
    stand_in(studio.bin, "tmux", TMUX)
    studio.scripts.mkdir(parents=True, exist_ok=True)
    for source, target in ((STUDIO, studio.scripts), (TOOLS, studio.scripts.parents[1])):
        for script in source.glob("*.sh"):
            shutil.copy(script, target / script.name)
    return studio


def tmux_log(studio: Studio) -> list[list[str]]:
    return [path.read_text().split("\0")[:-1] for path in sorted((studio.home / "tmux").iterdir())]


def guard_session(studio: Studio) -> tuple[list[str], dict[str, str]]:
    """Run on_start.sh, and give the command of the priority-guard session, as tmux would run it."""
    result = studio.run()
    assert result.returncode == 0, result.stderr
    started = [args for args in tmux_log(studio) if args[0] == "new-session" and "priority-guard" in args]
    assert len(started) == 1, tmux_log(studio)
    rest, env = started[0][1:], {}
    while rest and rest[0].startswith("-"):
        flag = rest.pop(0)
        if flag == "-e":
            name, value = rest.pop(0).split("=", 1)
            env[name] = value
        elif flag in ("-s", "-c", "-n", "-x", "-y"):
            rest.pop(0)
    return (["/bin/sh", "-c", rest[0]] if len(rest) == 1 else rest), env


def run_session(studio: Studio, **settings: str) -> subprocess.CompletedProcess:
    """The session gets no environment from on_start.sh: a tmux server that runs already has its own."""
    command, given = guard_session(studio)
    stand_ins(studio.bin)
    path = f"{studio.bin}:{studio.home}/.local/bin:/usr/bin:/bin"
    return run_group(command, env={"HOME": str(studio.home), "PATH": path, **settings, **given}, cwd=studio.home)


def test_replaces_an_older_guard_session_with_a_detached_one(studio):
    guard_session(studio)
    log = tmux_log(studio)
    [kill] = [at for at, args in enumerate(log) if args == ["kill-session", "-t", "priority-guard"]]
    [new] = [at for at, args in enumerate(log) if args[0] == "new-session" and "priority-guard" in args]
    assert kill < new
    assert "-d" in log[new] and log[new][log[new].index("-s") + 1] == "priority-guard"


def test_runs_the_guard_on_the_beat_file_and_starts_it_again_after_each_exit(studio):
    guard = studio.scripts.parents[1] / "idle_guard.sh"
    guard.write_text(
        """#!/bin/bash
printf '%s|%s|%s\\n' "$1" "$2" "${PRIORITY_GUARD_BEAT_SECONDS:-}" >>"$HOME/guard.log"
n=$(($(wc -l <"$HOME/guard.log")))
[ "$n" -lt 4 ] || kill -KILL 0
case $n in 1) exit 0 ;; 2) exit 1 ;; *) kill -TERM $$ ;; esac
"""
    )
    guard.chmod(0o755)
    studio.state.mkdir()
    (studio.state / "host.env").write_text("PRIORITY_GUARD_BEAT_SECONDS=42\n")
    done = run_session(studio)
    log = studio.home / "guard.log"
    assert log.exists(), done.stderr
    starts = [line.split("|") for line in log.read_text().splitlines()]
    assert starts == [[str(studio.state / "beat"), str(studio.scripts / "machine.sh"), "42"]] * 4


def test_the_session_stops_an_idle_studio(studio):
    studio.state.mkdir()
    (studio.home / "uptime").write_text("5000.00 1.00\n")
    (studio.home / "ps.txt").write_text("      1       0 sshd: /usr/sbin/sshd -D [listener]\n")
    (studio.state / "host.env").write_text(
        f"PRIORITY_GUARD_UPTIME_FILE={studio.home}/uptime\n"
        "PRIORITY_GUARD_PAUSE_SECONDS=7\nPRIORITY_GUARD_SETTLE_SECONDS=3\n"
    )
    stand_in(studio.bin, "lightning", 'echo "$LIGHTNING_TEAMSPACE $*" >>"$HOME/lightning.log"; kill -KILL 0')
    done = run_session(studio, LIGHTNING_TEAMSPACE="some-teamspace", TURN_PAUSE="7")
    log = studio.home / "lightning.log"
    assert log.exists(), done.stderr
    assert log.read_text().splitlines() == ["some-teamspace studio stop"]
    assert done.returncode == -signal.SIGKILL
