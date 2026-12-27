"""The studio start script, run from a copy in a temporary HOME, with fake npm, uv and tmux."""

import shutil
import stat
import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "tools" / "machines" / "lightning_studio" / "on_start.sh"
INSTALL_FOLDERS = ["pi-cli", "team-lead-agent/npm", "priority-dev"]
SENTINEL = "sk-or-sentinel-7f3a9c"
# One line for each call: program, folder, then each argument.
RECORD = """#!/bin/bash
{ printf '%s\\t%s' "${0##*/}" "$PWD"; for a in "$@"; do printf '\\t%s' "$a"; done; printf '\\n'; } >>"$HOME/calls.log"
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

    def run(self, **env: str) -> subprocess.CompletedProcess:
        # Only system folders follow the fakes, so that no real npm, uv or tmux can run.
        env = {"HOME": str(self.home), "PATH": f"{self.bin}:/usr/bin:/bin", **env}
        assert SCRIPT.is_file(), f"no script at {SCRIPT}"
        script = Path(shutil.copy(SCRIPT, self.scripts / "on_start.sh"))
        return subprocess.run([str(script)], env=env, cwd=self.home, capture_output=True, text=True, timeout=30)

    def calls(self) -> list[tuple[str, Path, list[str]]]:
        log = self.home / "calls.log"
        lines = log.read_text().splitlines() if log.exists() else []
        return [(name, Path(cwd), args) for name, cwd, *args in (line.split("\t") for line in lines)]

    def npm_calls(self) -> dict[str, list[str]]:
        return {str(cwd.relative_to(self.root)): args for name, cwd, args in self.calls() if name == "npm"}

    def tmux_calls(self, command: str) -> list[list[str]]:
        return [args for name, _, args in self.calls() if name == "tmux" and args[0] == command]


@pytest.fixture
def studio(tmp_path: Path) -> Studio:
    studio = Studio(tmp_path)
    (tmp_path / ".nvm").mkdir()
    (tmp_path / ".nvm" / "nvm.sh").write_text("")
    for folder in INSTALL_FOLDERS:
        (studio.root / folder).mkdir(parents=True, exist_ok=True)
    studio.scripts.mkdir(parents=True)
    studio.fake(studio.bin / "npm", 'case "$PWD" in */"${FAIL_IN:-none}") exit 1 ;; esac')
    # tmux fails to kill a session that does not exist, as after a studio start.
    studio.fake(studio.bin / "tmux", '[ "$1" != kill-session ]')
    # uv is only in ~/.local/bin, which the PATH of the boot hook does not have to hold.
    studio.fake(tmp_path / ".local" / "bin" / "uv")
    studio.fake(studio.root / "pi-cli" / "node_modules" / ".bin" / "pi", "echo 1.0.0")
    return studio


def test_installs_all_three_folders_when_no_install_is_complete(studio):
    result = studio.run()
    assert result.returncode == 0, result.stderr
    npm = studio.npm_calls()
    assert sorted(npm) == sorted(INSTALL_FOLDERS)
    assert all(args[0] == "ci" for args in npm.values())
    assert {"--omit=peer", "--legacy-peer-deps"} <= set(npm["team-lead-agent/npm"])
    assert "--omit=peer" not in npm["pi-cli"] + npm["priority-dev"]
    syncs = [(cwd, args) for name, cwd, args in studio.calls() if name == "uv"]
    assert syncs == [(studio.root / "priority-dev", ["sync", "--frozen"])]
    assert stat.S_IMODE(studio.state.stat().st_mode) == 0o700


@pytest.mark.parametrize("complete", INSTALL_FOLDERS)
def test_leaves_a_complete_folder_as_it_is(studio, complete):
    studio.complete(complete)
    result = studio.run()
    assert result.returncode == 0, result.stderr
    assert sorted(studio.npm_calls()) == sorted(set(INSTALL_FOLDERS) - {complete})


@pytest.mark.parametrize("broken", INSTALL_FOLDERS)
def test_a_failed_install_fails_the_script_and_starts_no_host(studio, broken):
    result = studio.run(FAIL_IN=broken)
    assert result.returncode != 0
    assert broken in studio.npm_calls()
    assert studio.tmux_calls("new-session") == []


def test_replaces_the_host_session_after_the_installs(studio):
    result = studio.run()
    assert result.returncode == 0, result.stderr
    [session] = studio.tmux_calls("new-session")
    assert "-d" in session
    assert session[session.index("-s") + 1] == "priority-host"
    assert str(studio.scripts / "host.sh") in " ".join(session)
    assert studio.tmux_calls("kill-session") == [["kill-session", "-t", "priority-host"]]
    order = [args[0] if name == "tmux" else name for name, _, args in studio.calls() if name != "pi"]
    assert order[-2:] == ["kill-session", "new-session"]
    assert order.count("npm") == 3 and order.count("uv") == 1


def test_host_off_installs_but_starts_no_host(studio):
    studio.state.mkdir()
    (studio.state / "host.off").touch()
    result = studio.run()
    assert result.returncode == 0, result.stderr
    assert sorted(studio.npm_calls()) == sorted(INSTALL_FOLDERS)
    assert studio.tmux_calls("new-session") == []


def test_no_key_from_env_reaches_an_argument_an_environment_or_the_output(studio):
    for folder in (studio.root, studio.root / "priority-dev"):
        (folder / ".env").write_text(f"OPENROUTER_API_KEY={SENTINEL}\nexport TELEGRAM_TOKEN='{SENTINEL}'\n")
    result = studio.run()
    assert result.returncode == 0, result.stderr
    assert studio.tmux_calls("new-session")
    seen = (studio.home / "calls.log").read_text() + (studio.home / "env.log").read_text()
    assert SENTINEL not in seen + result.stdout + result.stderr
