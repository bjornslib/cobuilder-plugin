"""Stand-in commands for the idle guard and the studio machine file. They read and write files in $HOME."""

import os
import signal
import subprocess
from pathlib import Path

TOOLS = Path(__file__).resolve().parents[2] / "tools"
GUARD = TOOLS / "idle_guard.sh"
STUDIO = TOOLS / "machines" / "lightning_studio"
MACHINE = STUDIO / "machine.sh"

# The sleep with the value of $TURN_PAUSE ends one turn of the guard. After $TURNS turns the stand-in kills
# the whole process group, so no test waits on the loop. Each other sleep returns at once.
SLEEP = """echo "sleep $*" >>"$HOME/events"
[ "$1" = "${TURN_PAUSE:-none}" ] || exit 0
[ "$(grep -cx "sleep $1" "$HOME/events")" -le "${TURNS:-5}" ] || kill -KILL 0"""
# The process table of $HOME/ps.txt: the columns of `ps -eo pid=,ppid=,args=`.
PS = """cat "$HOME/ps.txt" 2>/dev/null"""
# `-P <pid>` reads the process table. Each other call asks for the host, which $HOME/host_alive calls long.
PGREP = """if [ "$1" = -P ]; then
  exec awk -v p="$2" '$2 == p { print $1; found = 1 } END { exit !found }' "$HOME/ps.txt"
fi
echo "pgrep $*" >>"$HOME/events"
left=$(cat "$HOME/host_alive" 2>/dev/null || echo 0)
[ "$left" -gt 0 ] || exit 1
echo $((left - 1)) >"$HOME/host_alive"
echo 4242"""
PKILL = """echo "pkill $*" >>"$HOME/events\""""
# The browser editor runs only while $HOME/editor.json exists.
CURL = """case " $* " in
  *" --unix-socket ${PRIORITY_GUARD_EDITOR_SOCKET:-/.sentinels/ide/code-server.sock} "*"http://localhost/healthz "*)
    cat "$HOME/editor.json" 2>/dev/null || exit 7 ;;
  *) exit 7 ;;
esac"""
DOCKER = """[ "$*" = "ps -q" ] || exit 64
cat "$HOME/docker.ids" 2>/dev/null
exit "$(cat "$HOME/docker.code" 2>/dev/null || echo 0)\""""
STAND_INS = {"sleep": SLEEP, "ps": PS, "pgrep": PGREP, "pkill": PKILL, "curl": CURL, "docker": DOCKER}


def stand_in(folder: Path, name: str, body: str) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    (folder / name).write_text(f"#!/bin/bash\n{body}\n")
    (folder / name).chmod(0o755)


def stand_ins(folder: Path) -> None:
    for name, body in STAND_INS.items():
        stand_in(folder, name, body)


def run_group(argv: list[str], **options) -> subprocess.CompletedProcess:
    """Run in a new process group, so that a stand-in can end the loop with `kill -KILL 0`."""
    pipe = subprocess.PIPE
    process = subprocess.Popen(argv, start_new_session=True, stdout=pipe, stderr=pipe, text=True, **options)
    try:
        out, err = process.communicate(timeout=15)
    finally:
        if process.poll() is None:
            os.killpg(process.pid, signal.SIGKILL)
            process.wait()
    return subprocess.CompletedProcess(argv, process.returncode, out, err)
