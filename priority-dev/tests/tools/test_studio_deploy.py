"""The studio deploy, with a fake ssh that runs the remote part in a tmp HOME, and real tar on both sides."""

import shutil
import subprocess
from pathlib import Path

import pytest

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
tar_word='(^|[^[:alnum:]_.-])tar([^[:alnum:]_.-]|$)'
if [[ $* =~ $tar_word ]]; then
  {failure}
fi
export HOME="{self.remote}"
cd "$HOME"
pkill() {{ "{self.bin}/pkill" "$@"; }}
pgrep() {{ "{self.bin}/pgrep" "$@"; }}
tmux() {{ "{self.bin}/tmux" "$@"; }}
export -f pkill pgrep tmux
exec bash -c "$*" """,
        )

    def deploy(self) -> subprocess.CompletedProcess:
        assert SCRIPT.is_file(), f"no deploy script at {SCRIPT}"
        copy = self.tree / "tools" / "machines" / "lightning_studio" / "deploy.sh"
        shutil.copy(SCRIPT, copy)
        env = {"HOME": str(self.local), "PATH": f"{self.bin}:/usr/bin:/bin:/usr/sbin:/sbin"}
        return subprocess.run([str(copy)], env=env, capture_output=True, text=True, timeout=30)

    def calls(self, name: str) -> list[str]:
        log = self.bin / f"{name}.log"
        return log.read_text().splitlines() if log.exists() else []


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
