"""The studio deploy, with a fake ssh that runs the remote part in a tmp HOME, and a fake rsync on PATH."""

import shutil
import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "tools" / "machines" / "lightning_studio" / "deploy.sh"
PROGRAM = Path("probes") / "programs" / "gepa-armC3s-seeded-budget5-seed7.json"
START = "priority-dev-vision/priority-dev/tools/machines/lightning_studio/on_start.sh"
USER_LINE = 'echo user >>"$HOME/user.log"'


def executable(path: Path, body: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(f"#!/usr/bin/env bash\n{body}\n")
    path.chmod(0o755)


class Studio:
    """A laptop tree that holds a copy of the script, and the HOME of the machine that it deploys to."""

    def __init__(self, root: Path):
        self.local = root / "local"
        self.remote = root / "remote"
        self.bin = root / "bin"
        self.tree = root / "tree"
        self.script = self.tree / "tools" / "machines" / "lightning_studio" / "deploy.sh"
        self.script.parent.mkdir(parents=True)
        self.program = self.tree / PROGRAM
        self.program.parent.mkdir(parents=True)
        self.program.write_text("{}")
        for home in (self.local, self.remote):
            (home / ".nvm").mkdir(parents=True)
            (home / ".nvm" / "nvm.sh").write_text("")
        self.hook = self.remote / ".lightning_studio" / "on_start.sh"
        self.hook.parent.mkdir()
        self.started = self.remote / "started.log"
        executable(self.remote / START, 'echo started >>"$HOME/started.log"')
        self.fakes()

    def fakes(self, rsync_exit: int = 0) -> None:
        executable(self.bin / "rsync", f"printf '%s\\n' \"$@\" >>\"{self.bin}/rsync.log\"\nexit {rsync_exit}")
        # No process and no session to stop. The exported functions keep the real tools out of reach
        # when the remote part changes PATH.
        for name in ("pkill", "pgrep", "tmux"):
            executable(self.bin / name, "exit 1")
        executable(
            self.bin / "ssh",
            f"""echo "$*" >>"{self.bin}/ssh.log"
while [[ $1 == -* ]]; do
  if [[ $1 == -o ]]; then shift; fi
  shift
done
shift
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
        shutil.copy(SCRIPT, self.script)
        env = {"HOME": str(self.local), "PATH": f"{self.bin}:/usr/bin:/bin:/usr/sbin:/sbin"}
        return subprocess.run([str(self.script)], env=env, capture_output=True, text=True, timeout=30)

    def calls(self, name: str) -> list[str]:
        log = self.bin / f"{name}.log"
        return log.read_text().splitlines() if log.exists() else []


@pytest.fixture
def studio(tmp_path: Path) -> Studio:
    return Studio(tmp_path)


def excluded(args: list[str]) -> set[str]:
    joined = {arg.removeprefix("--exclude=") for arg in args if arg.startswith("--exclude=")}
    return joined | {value for flag, value in zip(args, args[1:]) if flag == "--exclude"}


def test_copies_the_tree_to_the_studio_without_the_secrets_and_the_packages(studio):
    result = studio.deploy()
    assert result.returncode == 0, result.stderr
    args = studio.calls("rsync")
    assert {".env", "node_modules", "fixtures/real"} <= {pattern.strip("/") for pattern in excluded(args)}
    source, destination = args[-2:]
    assert Path(source).resolve() == studio.tree.resolve()
    assert destination == "lightning:priority-dev-vision/priority-dev/"


def test_a_missing_program_file_stops_the_deploy_before_the_studio_is_touched(studio):
    studio.program.unlink()
    assert studio.deploy().returncode != 0
    assert studio.calls("ssh") == []
    assert studio.calls("rsync") == []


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
    assert START in lines[-1]
    assert studio.started.exists()


def test_a_failed_copy_does_not_start_the_studio(studio):
    studio.fakes(rsync_exit=23)
    assert studio.deploy().returncode != 0
    assert studio.calls("rsync")
    assert not studio.started.exists()
