"""The general idle guard, with a fake machine file and stand-in sleep, pgrep and pkill."""

import os
import signal
import time
from pathlib import Path

import pytest
from idle_guard_support import GUARD, run_group, stand_ins

# The fake machine. $HOME/in_use_codes and $HOME/stop_codes give the status of each call, one line for each;
# past their end the machine is idle and a stop succeeds.
MACHINE_FILE = """answer() {
  echo "$1" >>"$HOME/events"
  local code
  code=$(sed -n "$(grep -cx "$1" "$HOME/events")p" "$HOME/$1_codes" 2>/dev/null)
  return "${code:-$2}"
}
machine_in_use() { answer in_use 1; }
stop_machine() { answer stop 0; }
"""


class Guard:
    def __init__(self, home: Path):
        self.home = home
        self.beat = home / "beat"
        self.machine = home / "machine.sh"
        self.machine.write_text(MACHINE_FILE)
        stand_ins(home / "bin")

    def beat_age(self, seconds: float) -> None:
        self.beat.touch()
        then = time.time() - seconds
        os.utime(self.beat, (then, then))

    def codes(self, name: str, *codes: int) -> None:
        (self.home / f"{name}_codes").write_text("".join(f"{code}\n" for code in codes))

    def run(self, uptime: int = 1000, **settings: str) -> list[str]:
        """Run the guard for some turns, and give what it did, in order."""
        assert GUARD.is_file(), f"no script at {GUARD}"
        (self.home / "uptime").write_text(f"{uptime}.42 3.14\n")
        env = {
            "HOME": str(self.home),
            "PATH": f"{self.home}/bin:/usr/bin:/bin",
            "PRIORITY_GUARD_UPTIME_FILE": str(self.home / "uptime"),
            "PRIORITY_GUARD_PAUSE_SECONDS": "7",
            "PRIORITY_GUARD_SETTLE_SECONDS": "3",
            "TURN_PAUSE": "7",
            **settings,
        }
        env = {name: value for name, value in env.items() if value}
        self.done = run_group(["/bin/bash", str(GUARD), str(self.beat), str(self.machine)], env=env, cwd=self.home)
        events = self.home / "events"
        return events.read_text().splitlines() if events.exists() else []


@pytest.fixture
def guard(tmp_path: Path) -> Guard:
    return Guard(tmp_path)


def before_first_stop(events: list[str]) -> list[str]:
    assert "stop" in events, events
    return events[: events.index("stop")]


@pytest.mark.parametrize("beat_age", [None, 400], ids=["no beat file", "old beat file"])
def test_stops_an_idle_machine(guard, beat_age):
    if beat_age:
        guard.beat_age(beat_age)
    assert "stop" in guard.run()


@pytest.mark.parametrize(
    "beat_age, uptime, in_use",
    [(200, 1000, 1), (400, 600, 1), (400, 1000, 0), (400, 1000, 2), (400, 1000, 127)],
    ids=["fresh beat", "machine just started", "in use", "use check fails", "use check not found"],
)
def test_keeps_the_machine_and_the_host_and_goes_on_watching(guard, beat_age, uptime, in_use):
    guard.beat_age(beat_age)
    guard.codes("in_use", *[in_use] * 20)
    events = guard.run(uptime=uptime)
    assert "stop" not in events
    assert not [line for line in events if line.startswith("pkill")]
    # the stand-in sleep killed it: the guard did not end by itself
    assert guard.done.returncode == -signal.SIGKILL, guard.done.stderr


def test_stops_after_the_use_ends(guard):
    guard.codes("in_use", 2, 0)
    events = guard.run()
    assert before_first_stop(events).count("in_use") >= 3


@pytest.mark.parametrize(
    "setting, beat_age, uptime, stops",
    [
        ({"PRIORITY_GUARD_BEAT_SECONDS": "50"}, 100, 1000, True),
        ({"PRIORITY_GUARD_BEAT_SECONDS": "1000"}, 400, 1000, False),
        ({"PRIORITY_GUARD_UPTIME_SECONDS": "50"}, 400, 100, True),
        ({"PRIORITY_GUARD_UPTIME_SECONDS": "2000"}, 400, 1000, False),
    ],
)
def test_takes_the_limits_from_the_environment(guard, setting, beat_age, uptime, stops):
    guard.beat_age(beat_age)
    assert ("stop" in guard.run(uptime=uptime, **setting)) is stops


def test_ends_the_host_and_waits_for_it_and_settles_before_the_stop(guard):
    (guard.home / "host_alive").write_text("3\n")
    events = before_first_stop(guard.run())
    [kill] = [line for line in events if line.startswith("pkill")]
    assert kill.split()[1:3] == ["-TERM", "-f"] and "web_page_host" in kill and "--store" in kill
    looks = [at for at, line in enumerate(events) if line.startswith("pgrep")]
    # three looks find the host, and the fourth does not
    assert len(looks) >= 4 and events.index(kill) < looks[0], events
    assert all("web_page_host" in events[at] and " -f " in events[at] for at in looks), events
    assert "sleep 3" in events[looks[-1] :], events
    assert "sleep 3" not in events[: looks[-1]], events


def test_stops_the_machine_when_the_host_never_ends(guard):
    (guard.home / "host_alive").write_text("1000000\n")
    events = before_first_stop(guard.run())
    assert 1 <= len([line for line in events if line.startswith("pgrep")]) < 200


def test_tries_a_failed_stop_again_on_a_later_turn(guard):
    guard.codes("stop", 1)
    events = guard.run()
    first, second = [at for at, line in enumerate(events) if line == "stop"][:2]
    assert "sleep 7" in events[first:second], events


def test_waits_60_and_settles_30_seconds_by_default(guard):
    events = guard.run(PRIORITY_GUARD_PAUSE_SECONDS="", PRIORITY_GUARD_SETTLE_SECONDS="", TURN_PAUSE="60")
    assert "sleep 30" in before_first_stop(events)
    assert "sleep 60" in events
