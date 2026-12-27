"""The studio machine file of the idle guard, with a stand-in process table, terminals, editor and docker."""

import os
import subprocess
import time
from pathlib import Path

import pytest
from idle_guard_support import MACHINE, stand_in, stand_ins

IN_USE, IDLE = 0, 1
USER = "s_01hxyz"
LISTENER = (1, 0, "sshd: /usr/sbin/sshd -D [listener] 0 of 10-100 startups")


def session(title: str, *children: str, name: str = "sshd") -> list[tuple[int, int, str]]:
    """One ssh connection as the studio shows it: the root monitor, the session, and the programs of the session."""
    monitor = (100, 1, f"{name}: {USER} [priv]")
    return [LISTENER, monitor, (101, 100, f"{name}: {title}"), *((200 + at, 101, c) for at, c in enumerate(children))]


class Studio:
    def __init__(self, home: Path):
        self.home = home
        self.pts = home / "pts"
        self.pts.mkdir()
        stand_ins(home / "bin")
        self.processes(LISTENER)

    def processes(self, *rows: tuple[int, int, str]) -> None:
        (self.home / "ps.txt").write_text("".join(f"{pid:7d} {parent:7d} {args}\n" for pid, parent, args in rows))

    def terminal(self, number: int, read_ago: float, written_ago: float) -> None:
        tty = self.pts / str(number)
        tty.touch()
        now = time.time()
        os.utime(tty, (now - read_ago, now - written_ago))

    def editor(self, heartbeat_ago: float) -> None:
        beat = int((time.time() - heartbeat_ago) * 1000)
        (self.home / "editor.json").write_text(f'{{"status":"alive","lastHeartbeat":{beat}}}')

    def call(self, function: str, **settings: str) -> subprocess.CompletedProcess:
        assert MACHINE.is_file(), f"no script at {MACHINE}"
        env = {
            "HOME": str(self.home),
            "PATH": f"{self.home}/bin:/usr/bin:/bin",
            "PRIORITY_GUARD_PTS_DIR": str(self.pts),
            **settings,
        }
        argv = ["/bin/bash", "-c", f'. "$1" && {function}', "bash", str(MACHINE)]
        return subprocess.run(argv, env=env, cwd=self.home, capture_output=True, text=True, timeout=15)

    def check(self, **settings: str) -> int:
        done = self.call("machine_in_use", **settings)
        assert done.returncode in (IN_USE, IDLE), done.stderr
        return done.returncode


@pytest.fixture
def studio(tmp_path: Path) -> Studio:
    return Studio(tmp_path)


def test_a_studio_with_no_session_editor_or_container_is_idle(studio):
    assert studio.check() == IDLE


@pytest.mark.parametrize("name", ["sshd", "sshd-session"])
@pytest.mark.parametrize(
    "title, children, expected",
    [
        (f"{USER}@notty", ["bash -c sleep 9999"], IN_USE),
        (f"{USER}@notty", [], IDLE),
        (USER, [], IDLE),
    ],
    ids=["a command", "a command that ended", "a bare tunnel"],
)
def test_counts_an_ssh_session_only_when_it_runs_a_program(studio, name, title, children, expected):
    studio.processes(*session(title, *children, name=name))
    assert studio.check() == expected


def test_does_not_count_a_program_that_only_names_a_session(studio):
    studio.processes(LISTENER, (300, 1, f"grep sshd: {USER}@notty"), (301, 300, "cat"))
    assert studio.check() == IDLE


@pytest.mark.parametrize("name", ["sshd", "sshd-session"])
@pytest.mark.parametrize(
    "read_ago, written_ago, expected",
    [(1700, 9000, IN_USE), (9000, 1700, IN_USE), (1900, 1900, IDLE)],
    ids=["input lately", "output lately", "quiet"],
)
def test_counts_a_terminal_only_with_input_or_output_in_30_minutes(studio, name, read_ago, written_ago, expected):
    studio.processes(*session(f"{USER}@pts/3", "-bash", name=name))
    studio.terminal(3, read_ago, written_ago)
    # another terminal file that was used now belongs to no ssh session
    studio.terminal(4, 0, 0)
    assert studio.check() == expected


@pytest.mark.parametrize("heartbeat_ago, expected", [(500, IN_USE), (700, IDLE)])
def test_counts_the_browser_editor_for_10_minutes_after_its_heartbeat(studio, heartbeat_ago, expected):
    studio.editor(heartbeat_ago)
    assert studio.check() == expected


def test_asks_the_editor_on_the_socket_of_the_setting(studio):
    studio.editor(60)
    assert studio.check(PRIORITY_GUARD_EDITOR_SOCKET=str(studio.home / "editor.sock")) == IN_USE


@pytest.mark.parametrize("ids, code, expected", [("3f9a1c2b7d10\n", 0, IN_USE), ("", 0, IDLE), ("", 1, IDLE)])
def test_counts_a_running_container(studio, ids, code, expected):
    (studio.home / "docker.ids").write_text(ids)
    (studio.home / "docker.code").write_text(str(code))
    assert studio.check() == expected


def test_takes_the_idle_limits_of_terminal_and_editor_from_the_environment(studio):
    studio.processes(*session(f"{USER}@pts/3", "-bash"))
    studio.terminal(3, 600, 600)
    studio.editor(300)
    assert studio.check(PRIORITY_GUARD_TTY_IDLE_SECONDS="120", PRIORITY_GUARD_EDITOR_IDLE_SECONDS="120") == IDLE
    assert studio.check(PRIORITY_GUARD_TTY_IDLE_SECONDS="120") == IN_USE
    assert studio.check(PRIORITY_GUARD_EDITOR_IDLE_SECONDS="120") == IN_USE


@pytest.mark.parametrize("code", [0, 1])
def test_stops_the_studio_of_its_teamspace_and_gives_the_result(studio, code):
    lightning = f'echo "$LIGHTNING_TEAMSPACE $*" >>"$HOME/lightning.log"; exit {code}'
    stand_in(studio.home / "bin", "lightning", lightning)
    done = studio.call("stop_machine", LIGHTNING_TEAMSPACE="some-teamspace")
    assert (done.returncode == 0) is (code == 0), done.stderr
    assert (studio.home / "lightning.log").read_text().splitlines() == ["some-teamspace studio stop"]


def test_bounds_docker_to_60_seconds_and_the_stop_to_600(studio):
    stand_in(studio.home / "bin", "timeout", 'echo "$*" >>"$HOME/timeout.log"; shift; exec "$@"')
    stand_in(studio.home / "bin", "lightning", "exit 0")
    assert studio.check() == IDLE
    assert studio.call("stop_machine").returncode == 0
    assert (studio.home / "timeout.log").read_text().splitlines() == ["60 docker ps -q", "600 lightning studio stop"]


@pytest.mark.parametrize("code, expected", [(124, IN_USE), (1, IDLE)], ids=["a docker that hangs", "a docker that fails"])
def test_counts_a_docker_that_times_out_as_in_use(studio, code, expected):
    stand_in(studio.home / "bin", "timeout", f"exit {code}")
    assert studio.check() == expected
