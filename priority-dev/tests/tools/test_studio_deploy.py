"""The studio deploy, with a fake ssh that runs the remote part in a tmp HOME, and real tar on both sides."""

import fcntl
import shutil
import subprocess
from pathlib import Path

import pytest
from studio_lock_support import Fifo, fake_flock

SCRIPT = Path(__file__).resolve().parents[2] / "tools" / "machines" / "lightning_studio" / "deploy.sh"
PROGRAM = "probes/programs/gepa-armC3s-seeded-budget5-seed7.json"
ON_START = "tools/machines/lightning_studio/on_start.sh"
ON_START_BODY = 'echo started >>"$HOME/started.log"'
TARGET = "priority-dev-vision/priority-dev"
USER_LINE = 'echo user >>"$HOME/user.log"'

SENT = ["README.md", "hosts/durable/web_page_host.ts", "fixtures/sample.json", PROGRAM]
HELD_BACK = [
    ".env",
    "hosts/durable/.env",
    "node_modules/pkg/index.js",
    "hosts/durable/node_modules/pkg/index.js",
    ".venv/pyvenv.cfg",
    "tools/__pycache__/mod.pyc",
    "probes/logs/run.log",
    "fixtures/real/thread.json",
]


def write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)


def executable(path: Path, body: str) -> None:
    write(path, f"#!/usr/bin/env bash\n{body}\n")
    path.chmod(0o755)


class Studio:
    """A laptop tree that holds a copy of the script, and the HOME of the machine that it deploys to."""

    def __init__(self, root: Path):
        self.local = root / "local"
        self.remote = root / "remote"
        self.target = self.remote / TARGET
        self.bin = root / "bin"
        self.tree = root / "tree"
        for name in SENT + HELD_BACK:
            write(self.tree / name, f"laptop {name}\n")
        executable(self.tree / ON_START, ON_START_BODY)
        for home in (self.local, self.remote):
            write(home / ".nvm" / "nvm.sh", "")
        self.hook = self.remote / ".lightning_studio" / "on_start.sh"
        self.hook.parent.mkdir()
        self.started = self.remote / "started.log"
        self.failed_copy = root / "failed_copy"
        self.fakes()

    def fakes(self, copy_fails: bool = False) -> None:
        executable(self.bin / "rsync", f'echo "$*" >>"{self.bin}/rsync.log"\nexit 127')
        # No process and no session to stop. The exported functions keep the real tools out of reach
        # when the remote part changes PATH.
        for name in ("pkill", "pgrep", "tmux"):
            executable(self.bin / name, "exit 1")
        fake_flock(self.bin)
        # The copy is the ssh call whose remote command runs tar.
        failure = f'cat >/dev/null\n  touch "{self.failed_copy}"\n  exit 1' if copy_fails else ":"
        executable(
            self.bin / "ssh",
            f"""while [[ $1 == -* ]]; do
  if [[ $1 == -o ]]; then shift; fi
  shift
done
echo "$1" >>"{self.bin}/ssh.log"
shift
export HOME="{self.remote}"
tar_word='(^|[^[:alnum:]_.-])tar([^[:alnum:]_.-]|$)'
if [[ $* =~ $tar_word ]]; then
  {failure}
elif [[ -p $HOME/gate ]]; then
  # The test acts between the copy and the remote script.
  echo copied >>"$HOME/events"
  read -r _ <"$HOME/gate"
fi
cd "$HOME"
pkill() {{ "{self.bin}/pkill" "$@"; }}
pgrep() {{ "{self.bin}/pgrep" "$@"; }}
tmux() {{ "{self.bin}/tmux" "$@"; }}
export -f pkill pgrep tmux
exec bash -c "$*" """,
        )

    def start(self, *args: str) -> subprocess.Popen:
        assert SCRIPT.is_file(), f"no deploy script at {SCRIPT}"
        copy = self.tree / "tools" / "machines" / "lightning_studio" / "deploy.sh"
        shutil.copy(SCRIPT, copy)
        env = {"HOME": str(self.local), "PATH": f"{self.bin}:/usr/bin:/bin:/usr/sbin:/sbin"}
        pipe = subprocess.PIPE
        return subprocess.Popen(
            [str(copy), *args], cwd=self.local.parent, env=env, stdout=pipe, stderr=pipe, text=True
        )

    def deploy(self, *args: str) -> subprocess.CompletedProcess:
        return finish(self.start(*args))

    def calls(self, name: str) -> list[str]:
        log = self.bin / f"{name}.log"
        return log.read_text().splitlines() if log.exists() else []


def finish(process: subprocess.Popen) -> subprocess.CompletedProcess:
    try:
        out, err = process.communicate(timeout=30)
    finally:
        process.kill()
    return subprocess.CompletedProcess(process.args, process.returncode, out, err)


@pytest.fixture
def studio(tmp_path: Path) -> Studio:
    return Studio(tmp_path)


def test_sends_the_tree_to_the_studio_without_the_secrets_the_packages_and_the_private_data(studio):
    result = studio.deploy()
    assert result.returncode == 0, result.stderr
    assert set(studio.calls("ssh")) == {"lightning"}
    assert studio.calls("rsync") == []
    arrived = {name: (studio.target / name).read_text() for name in SENT if (studio.target / name).is_file()}
    assert arrived == {name: f"laptop {name}\n" for name in SENT}
    assert [name for name in HELD_BACK if (studio.target / name).exists()] == []
    assert studio.started.exists()


def test_replaces_old_sources_and_deletes_nothing_on_the_studio(studio):
    kept = ["node_modules/installed/index.js", "hosts/durable/node_modules/installed/index.js", "only-here.txt"]
    for name in kept:
        write(studio.target / name, "studio\n")
    write(studio.target / "README.md", "studio\n")
    result = studio.deploy()
    assert result.returncode == 0, result.stderr
    assert (studio.target / "README.md").read_text() == "laptop README.md\n"
    assert [name for name in kept if not (studio.target / name).is_file()] == []


def test_a_missing_program_file_stops_the_deploy_before_the_studio_is_touched(studio):
    (studio.tree / PROGRAM).unlink()
    assert studio.deploy().returncode != 0
    assert studio.calls("ssh") == []


def test_two_deploys_keep_the_user_line_and_leave_one_start_line_at_the_end(studio):
    studio.hook.write_text(
        f"{USER_LINE}\n"
        'bash "$HOME/old/studio_on_start.sh"\n'
        'bash "$HOME/old/tools/machines/lightning_studio/on_start.sh"\n'
    )
    for _ in range(2):
        result = studio.deploy()
        assert result.returncode == 0, result.stderr
    lines = [line for line in studio.hook.read_text().splitlines() if line.strip()]
    assert lines.count(USER_LINE) == 1
    assert [line for line in lines if "on_start.sh" in line] == [lines[-1]]
    assert f"{TARGET}/{ON_START}" in lines[-1]
    assert studio.started.exists()


def test_a_failed_copy_does_not_start_the_studio(studio):
    executable(studio.target / ON_START, ON_START_BODY)  # left by an earlier deploy
    studio.fakes(copy_fails=True)
    assert studio.deploy().returncode != 0
    assert studio.failed_copy.exists()
    assert not studio.started.exists()


def test_the_host_starts_without_the_token_that_a_tcp_port_served_and_a_later_deploy_keeps_the_new_one(studio):
    token = studio.remote / "priority-dev-vision" / "state" / "page-token"
    seen = studio.remote / "token-at-start"
    executable(studio.tree / ON_START, 'cat "$HOME/priority-dev-vision/state/page-token" >"$HOME/token-at-start" || :')
    write(token, "old-token\n")
    result = studio.deploy()
    assert result.returncode == 0, result.stderr
    assert "old-token" not in seen.read_text()

    write(token, "new-token\n")  # as the host makes it, which removes its socket when it stops
    result = studio.deploy()
    assert result.returncode == 0, result.stderr
    assert token.read_text() == "new-token\n"
    assert seen.read_text() == "new-token\n"


def test_keeps_the_token_of_a_studio_that_already_has_the_page_socket(studio):
    state = studio.remote / "priority-dev-vision" / "state"
    write(state / "page-token", "kept-token\n")
    write(state / "web.sock", "")
    result = studio.deploy()
    assert result.returncode == 0, result.stderr
    assert (state / "page-token").read_text() == "kept-token\n"


def test_touches_nothing_on_the_studio_while_a_start_installs(studio):
    marker = studio.target / "node_modules" / ".package-lock.json"
    write(marker, "{}")
    write(studio.target / "README.md", "studio\n")
    events, gate = Fifo(studio.remote / "events"), Fifo(studio.remote / "gate")
    # As on_start.sh: it takes the lock, so a deploy that still holds it here would never end.
    lock_path = studio.target.parent / "on_start.lock"
    executable(studio.tree / ON_START, f'exec 9>>"$HOME/priority-dev-vision/on_start.lock"\nflock 9\n{ON_START_BODY}')
    with lock_path.open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)  # a start installs
        deploy = studio.start()
        assert events.line() == "waits"
        assert (studio.target / "README.md").read_text() == "studio\n"
        fcntl.flock(lock, fcntl.LOCK_UN)
        assert events.line() == "copied"
        fcntl.flock(lock, fcntl.LOCK_EX)  # a second start, after the copy
        gate.send()
        assert events.line() == "waits"
        assert marker.exists()
        fcntl.flock(lock, fcntl.LOCK_UN)
        result = finish(deploy)
    assert result.returncode == 0, result.stderr
    assert not marker.exists()
    assert studio.started.exists()


# openrig-borrowings slice 17: --config <file> copies the config file of the host to the studio.

CONFIG = "version: 1\n# the file of the laptop\nmodels:\n  team_lead: openrouter/a/b\n"
REMOTE_CONFIG = "priority-dev-vision/state/priority.yaml"


@pytest.mark.parametrize("before", [None, "version: 1\n# the old file of the studio\n"])
def test_config_copies_the_named_file_beside_the_store_of_the_host(studio, before):
    write(studio.local.parent / "my config.yaml", CONFIG)
    if before is not None:
        write(studio.remote / REMOTE_CONFIG, before)
    result = studio.deploy("--config", "my config.yaml")
    assert result.returncode == 0, result.stderr
    assert (studio.remote / REMOTE_CONFIG).read_text() == CONFIG
    assert studio.started.exists()


def test_a_deploy_with_no_config_keeps_the_file_of_the_studio(studio):
    write(studio.remote / REMOTE_CONFIG, "version: 1\n# of the studio\n")
    write(studio.tree / "priority.yaml", CONFIG)
    result = studio.deploy()
    assert result.returncode == 0, result.stderr
    assert (studio.remote / REMOTE_CONFIG).read_text() == "version: 1\n# of the studio\n"


def test_a_config_file_that_does_not_exist_stops_the_deploy_before_the_studio_is_touched(studio):
    result = studio.deploy("--config", "no-such.yaml")
    assert result.returncode != 0
    assert "no-such.yaml" in result.stderr
    assert studio.calls("ssh") == []
