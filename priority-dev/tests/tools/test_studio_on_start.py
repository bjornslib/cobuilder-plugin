"""The studio start script, run from a copy in a temporary HOME, with fake npm, uv and tmux."""

import stat
from pathlib import Path

import pytest
from studio_lock_support import Fifo
from studio_start_support import INSTALL_FOLDERS, SENTINEL, Studio, finish, new_studio


@pytest.fixture
def studio(tmp_path: Path) -> Studio:
    return new_studio(tmp_path)


def host_sessions(studio: Studio) -> list[list[str]]:
    return [args for args in studio.tmux_calls("new-session") if args[args.index("-s") + 1] == "priority-host"]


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
    assert [cwd for name, cwd, _ in studio.calls() if name == "npm"].count(studio.root / broken) == 6
    assert studio.tmux_calls("new-session") == []


def test_replaces_the_host_session_after_the_installs(studio):
    result = studio.run()
    assert result.returncode == 0, result.stderr
    [session] = host_sessions(studio)
    assert "-d" in session
    assert str(studio.scripts / "host.sh") in " ".join(session)
    kill = ["kill-session", "-t", "priority-host"]
    assert studio.tmux_calls("kill-session").count(kill) == 1
    tmux = [args for name, _, args in studio.calls() if name == "tmux"]
    assert tmux.index(kill) < tmux.index(session)
    order = [name for name, _, _ in studio.calls() if name != "pi"]
    assert order.count("npm") == 3 and order.count("uv") == 1
    assert "npm" not in order[order.index("tmux") :] and "uv" not in order[order.index("tmux") :]


def test_a_failed_fetch_of_fd_and_rg_still_starts_the_host(studio):
    studio.fake(studio.bin / "node", "exit 1")
    result = studio.run()
    assert result.returncode == 0, result.stderr
    assert len(host_sessions(studio)) == 1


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


def test_a_second_run_waits_for_the_first_and_then_does_its_own_checks(studio):
    events, release = Fifo(studio.home / "events"), Fifo(studio.home / "release")
    # Each install names its run. The first one then stays open until the test releases it.
    studio.fake(
        studio.bin / "npm",
        'echo "npm $RUN" >>"$HOME/events"\n'
        'mkdir "$HOME/first" 2>/dev/null && read -r _ <"$HOME/release"\n'
        "mkdir -p node_modules && echo {} >node_modules/.package-lock.json",
    )
    first = studio.start(RUN="first")
    try:
        assert events.line() == "npm first"
        second = studio.start(RUN="second")
        assert events.line() == "waits"
    finally:
        release.send()
    for result in (finish(first), finish(second)):
        assert result.returncode == 0, result.stderr
    # The second run found the three complete installs of the first one.
    assert sorted(studio.npm_calls()) == sorted(INSTALL_FOLDERS)
    assert [name for name, _, _ in studio.calls()].count("npm") == 3
    assert len(host_sessions(studio)) == 2


def test_no_tmux_session_keeps_the_lock(studio):
    hold = Fifo(studio.home / "hold")
    # As the tmux server: a process that stays, with every descriptor that the script gave to tmux.
    studio.fake(
        studio.bin / "tmux",
        '[ "$1" = new-session ] && { read -r _ <"$HOME/hold" >/dev/null 2>&1 & }\n[ "$1" != kill-session ]',
    )
    try:
        for _ in range(2):
            result = studio.run()
            assert result.returncode == 0, result.stderr
    finally:
        # one reader for each session of each run: the host and the guard
        hold.send(4)


@pytest.mark.parametrize("program", ["npm", "uv", "rm"])
def test_a_step_that_fails_once_runs_again_and_the_host_starts(studio, program):
    real = 'exec /bin/rm "$@"' if program == "rm" else "exit 0"
    fail_once = f'mkdir "$HOME/failed" 2>/dev/null && exit 1\n{real}'
    studio.fake(studio.home / ".local" / "bin" / "uv" if program == "uv" else studio.bin / program, fail_once)
    result = studio.run()
    assert result.returncode == 0, result.stderr
    calls = [(cwd, args) for name, cwd, args in studio.calls() if name == program]
    steps = {"npm": 3, "uv": 1, "rm": 1}[program]
    assert len(calls) == steps + 1
    assert calls[0] == calls[1]
    assert studio.tmux_calls("new-session")


def test_removes_a_venv_without_its_python_before_the_sync(studio):
    venv = studio.root / "priority-dev" / ".venv"
    (venv / "lib").mkdir(parents=True)
    (venv / "pyvenv.cfg").write_text("home = /gone\n")
    (venv / "lib64").symlink_to("lib")
    # As uv on the studio: the sync fails on the partial folder.
    studio.fake(studio.home / ".local" / "bin" / "uv", "[ ! -e .venv ]")
    result = studio.run()
    assert result.returncode == 0, result.stderr
    assert not venv.exists()


def test_keeps_a_venv_that_has_its_python(studio):
    python = studio.root / "priority-dev" / ".venv" / "bin" / "python"
    studio.fake(python)
    result = studio.run()
    assert result.returncode == 0, result.stderr
    assert python.exists()
