"""The studio HOME for the start script tests, with fake npm, node, uv, tmux and flock."""

import shutil
import subprocess
from pathlib import Path

from studio_lock_support import fake_flock

SCRIPT = Path(__file__).resolve().parents[2] / "tools" / "machines" / "lightning_studio" / "on_start.sh"
INSTALL_FOLDERS = ["pi-cli", "team-lead-agent/npm", "priority-dev"]
SENTINEL = "sk-or-sentinel-7f3a9c"
# One line for each call: program, folder, then each argument.
RECORD = """#!/bin/bash
{ printf '%s\\t%s' "${0##*/}" "$PWD"; for a in "$@"; do printf '\\t%s' "${a//$'\\n'/ }"; done; printf '\\n'; } >>"$HOME/calls.log"
env >>"$HOME/env.log"
"""


class Studio:
    def __init__(self, home: Path):
        self.home = home
        self.root = home / "priority-dev-vision"
        self.state = self.root / "state"
        self.scripts = self.root / "priority-dev" / "tools" / "machines" / "lightning_studio"
        self.bin = home / "bin"

    def fake(self, path: Path, body: str = "exit 0") -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(f"{RECORD}{body}\n")
        path.chmod(0o755)

    def complete(self, folder: str) -> None:
        marker = self.root / folder / "node_modules" / ".package-lock.json"
        marker.parent.mkdir(parents=True, exist_ok=True)
        marker.write_text("{}")

    def start(self, **env: str) -> subprocess.Popen:
        # Only system folders follow the fakes, so that no real npm, uv or tmux can run.
        env = {"HOME": str(self.home), "PATH": f"{self.bin}:/usr/bin:/bin", "PRIORITY_RETRY_PAUSE": "0", **env}
        assert SCRIPT.is_file(), f"no script at {SCRIPT}"
        script = self.scripts / "on_start.sh"
        if not script.exists():
            shutil.copy(SCRIPT, script)
        pipe = subprocess.PIPE
        return subprocess.Popen([str(script)], env=env, cwd=self.home, stdout=pipe, stderr=pipe, text=True)

    def run(self, **env: str) -> subprocess.CompletedProcess:
        return finish(self.start(**env))

    def calls(self) -> list[tuple[str, Path, list[str]]]:
        log = self.home / "calls.log"
        lines = log.read_text().splitlines() if log.exists() else []
        return [(name, Path(cwd), args) for name, cwd, *args in (line.split("\t") for line in lines)]

    def npm_calls(self) -> dict[str, list[str]]:
        return {str(cwd.relative_to(self.root)): args for name, cwd, args in self.calls() if name == "npm"}

    def tmux_calls(self, command: str) -> list[list[str]]:
        return [args for name, _, args in self.calls() if name == "tmux" and args[0] == command]


def finish(process: subprocess.Popen) -> subprocess.CompletedProcess:
    try:
        out, err = process.communicate(timeout=30)
    finally:
        process.kill()
    return subprocess.CompletedProcess(process.args, process.returncode, out, err)


def new_studio(tmp_path: Path) -> Studio:
    """A studio HOME with no complete install, and its fakes."""
    studio = Studio(tmp_path)
    (tmp_path / ".nvm").mkdir()
    (tmp_path / ".nvm" / "nvm.sh").write_text("")
    for folder in INSTALL_FOLDERS:
        (studio.root / folder).mkdir(parents=True, exist_ok=True)
    studio.scripts.mkdir(parents=True)
    studio.fake(studio.bin / "npm", 'case "$PWD" in */"${FAIL_IN:-none}") exit 1 ;; esac')
    studio.fake(studio.bin / "node")
    # tmux fails to kill a session that does not exist, as after a studio start.
    studio.fake(studio.bin / "tmux", '[ "$1" != kill-session ]')
    # uv is only in ~/.local/bin, which the PATH of the boot hook does not have to hold.
    studio.fake(tmp_path / ".local" / "bin" / "uv")
    studio.fake(studio.root / "pi-cli" / "node_modules" / ".bin" / "pi", "echo 1.0.0")
    fake_flock(studio.bin)
    return studio
