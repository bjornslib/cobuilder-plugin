"""The studio host script (environment and restart loop), with a fake node on PATH."""

import shutil
import stat
import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "tools" / "machines" / "lightning_studio" / "host.sh"

# Records argv, env and folder of each start, prints the page address with the token as the real host does, and
# exits with the code of this start from the "codes" file (0 past its end). The last line has no newline.
NODE = """#!/usr/bin/env bash
n=$(( $(cat "$FAKE_LOG/count" 2>/dev/null || echo 0) + 1 ))
echo "$n" >"$FAKE_LOG/count"
printf '%s\\n' "$@" >"$FAKE_LOG/argv.$n"
env >"$FAKE_LOG/env.$n"
pwd -P >"$FAKE_LOG/cwd.$n"
echo "fake host up $n"
echo "open http://127.0.0.1:62600/#token=$WEB_PAGE_TOKEN"
printf 'fake stderr %s http://127.0.0.1:62600/#token=%s' "$n" "$WEB_PAGE_TOKEN" >&2
code=$(sed -n "${n}p" "$FAKE_LOG/codes" 2>/dev/null)
exit "${code:-0}"
"""

DOT_ENV = (
    "OPENROUTER_API_KEY=sentinel-openrouter-old\n"
    'export OPENROUTER_API_KEY="sentinel-openrouter"\r\n'
    "# OPENROUTER_API_KEY=sentinel-commented\n"
    "NVIDIA_API_KEY='sentinel-nvidia'\n"
    'export TELEGRAM_TOKEN="12345:sentinel-telegram"\r\n'
)


class Studio:
    """A studio home folder in a temporary folder."""

    def __init__(self, home: Path):
        self.home = home
        self.root = home / "priority-dev-vision"
        self.state = self.root / "state"
        self.src = self.root / "priority-dev"
        self.bin = home / "fake-bin"
        self.log = home / "fake-log"
        for folder in (self.bin, self.log, home / ".nvm", self.src / "hosts" / "durable" / "engineer_channels"):
            folder.mkdir(parents=True)
        (home / ".nvm" / "nvm.sh").write_text("")
        node = self.bin / "node"
        node.write_text(NODE)
        node.chmod(0o755)

    def run(self, *codes: int) -> subprocess.CompletedProcess:
        """Run host.sh until it ends. `codes` are the exit codes of the fake host, one for each start."""
        script = self.src / "tools" / "machines" / "lightning_studio" / "host.sh"
        script.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(SCRIPT, script)
        (self.log / "count").unlink(missing_ok=True)
        (self.log / "codes").write_text("".join(f"{code}\n" for code in codes))
        env = {
            "HOME": str(self.home),
            "PATH": f"{self.bin}:/usr/bin:/bin",
            "FAKE_LOG": str(self.log),
            "PRIORITY_RESTART_PAUSE": "0",
        }
        done = subprocess.run(["/bin/bash", str(script)], env=env, capture_output=True, text=True, timeout=30)
        assert done.returncode == 0, done.stderr
        return done

    def host_env(self, *lines: str) -> None:
        self.state.mkdir(parents=True, exist_ok=True)
        (self.state / "host.env").write_text("".join(f"{line}\n" for line in lines))

    def dot_env(self) -> None:
        (self.root / ".env").write_bytes(DOT_ENV.encode())

    def starts(self) -> int:
        return int((self.log / "count").read_text())

    def argv(self, start: int = 1) -> list[str]:
        return (self.log / f"argv.{start}").read_text().splitlines()

    def options(self) -> dict[str, str | None]:
        """Each `--flag` of the first start, with its value, or None for a flag with no value."""
        argv = self.argv()
        following = argv[1:] + ["--"]
        return {
            flag: None if value.startswith("--") else value
            for flag, value in zip(argv, following)
            if flag.startswith("--")
        }

    def env(self, start: int = 1) -> dict[str, str]:
        # split on "\n" only, so that a carriage return that stays in a value is seen
        lines = (self.log / f"env.{start}").read_bytes().decode().split("\n")
        return dict(line.split("=", 1) for line in lines if "=" in line)

    def host_log(self) -> str:
        return (self.state / "host.log").read_text()


def test_starts_the_host_again_after_each_failure_and_stops_after_a_clean_exit(tmp_path):
    studio = Studio(tmp_path)
    studio.run(1, 1, 0)
    assert studio.starts() == 3
    assert studio.argv(1) == studio.argv(3)
    log = studio.host_log()
    assert all(f"fake host up {n}" in log and f"fake stderr {n}" in log for n in (1, 2, 3))


def test_does_not_start_again_after_a_clean_exit(tmp_path):
    studio = Studio(tmp_path)
    studio.run(0)
    assert studio.starts() == 1


def test_makes_a_private_page_token_once_and_keeps_it(tmp_path):
    studio = Studio(tmp_path)
    studio.run(0)
    token_file = studio.state / "page-token"
    token = token_file.read_text().strip()
    assert len(token) >= 32
    assert stat.S_IMODE(token_file.stat().st_mode) == 0o600
    assert stat.S_IMODE(studio.state.stat().st_mode) == 0o700
    assert studio.env()["WEB_PAGE_TOKEN"] == token

    studio.run(0)
    assert studio.env()["WEB_PAGE_TOKEN"] == token


def test_closes_a_state_folder_that_others_can_open(tmp_path):
    studio = Studio(tmp_path)
    studio.state.mkdir(parents=True)
    studio.state.chmod(0o755)
    studio.run(0)
    assert stat.S_IMODE(studio.state.stat().st_mode) == 0o700


def test_fills_an_empty_page_token_file(tmp_path):
    studio = Studio(tmp_path)
    studio.state.mkdir(parents=True)
    (studio.state / "page-token").write_text("")
    studio.run(0)
    assert len(studio.env()["WEB_PAGE_TOKEN"]) >= 32


def test_runs_the_web_host_on_the_studio_folders(tmp_path):
    studio = Studio(tmp_path)
    studio.run(0)
    root = studio.root
    assert studio.argv()[0] == "web_page_host.ts"
    cwd = (studio.log / "cwd.1").read_text().strip()
    assert Path(cwd) == (studio.src / "hosts" / "durable" / "engineer_channels").resolve()
    assert studio.options() == {
        "--store": f"{studio.state}/store.sqlite",
        "--socket": f"{studio.state}/web.sock",
        "--team-leads": "local",
        "--sandbox": None,
        "--home": f"{root}",
        "--env-file": f"{root}/.env",
        "--vault-dir": f"{root}/secrets",
        "--pi-path": f"{root}/pi-cli/node_modules/.bin/pi",
        "--repos-root": f"{root}/repos",
        "--jobs-root": f"{root}/jobs",
        "--agent-template": f"{root}/team-lead-agent",
        "--nvm-dir": f"{tmp_path}/.nvm",
        "--sandbox-ro": f"{root}/pi-cli",
        "--beat": f"{studio.state}/beat",
    }
    assert (root / "secrets").is_dir()


@pytest.mark.parametrize(
    "lines, expected",
    [
        (["PRIORITY_AWAKE_AFTER_WORK_MINUTES=30"], {"--awake-after-work-minutes": "30"}),
        (["PRIORITY_AWAKE_WAITING_MINUTES=600"], {"--awake-while-waiting-minutes": "600"}),
    ],
)
def test_passes_only_the_awake_limits_that_host_env_sets(tmp_path, lines, expected):
    studio = Studio(tmp_path)
    studio.host_env(*lines)
    studio.run(0)
    assert {flag: value for flag, value in studio.options().items() if flag.startswith("--awake")} == expected


def test_passes_the_settings_of_host_env_to_the_host(tmp_path):
    studio = Studio(tmp_path)
    studio.host_env("PRIORITY_MODEL_KEY_ENV=NVIDIA_API_KEY", "PRIORITY_ORCHESTRATOR_MODEL=nvidia/some-model")
    studio.run(0)
    assert studio.options()["--model-key-env"] == "NVIDIA_API_KEY"
    assert studio.env()["PRIORITY_ORCHESTRATOR_MODEL"] == "nvidia/some-model"


def test_exports_the_keys_of_the_last_active_dot_env_lines(tmp_path):
    studio = Studio(tmp_path)
    studio.dot_env()
    studio.run(0)
    env = studio.env()
    assert env["OPENROUTER_API_KEY"] == "sentinel-openrouter"
    assert env["NVIDIA_API_KEY"] == "sentinel-nvidia"
    assert env["TELEGRAM_BOT_TOKEN"] == "12345:sentinel-telegram"


def test_keeps_keys_and_the_page_token_out_of_the_arguments_and_the_log(tmp_path):
    studio = Studio(tmp_path)
    studio.dot_env()
    done = studio.run(1, 0)
    token = (studio.state / "page-token").read_text().strip()
    assert studio.env()["WEB_PAGE_TOKEN"] == token
    log = studio.host_log()
    # the lines with the token stay in the log, also the last one, which has no newline
    assert log.count("http://127.0.0.1:62600/") == 4
    seen = [log, done.stdout, done.stderr, *studio.argv(1), *studio.argv(2)]
    for secret in (token, "sentinel"):
        assert not any(secret in text for text in seen), secret


def test_does_not_give_the_real_bot_token_to_a_stand_in_telegram(tmp_path):
    studio = Studio(tmp_path)
    studio.dot_env()
    studio.host_env("TELEGRAM_API_URL=http://127.0.0.1:62700")
    studio.run(0)
    env = studio.env()
    assert env["TELEGRAM_API_URL"] == "http://127.0.0.1:62700"
    # the host turns Telegram off without a token, so there must be one
    assert env["TELEGRAM_BOT_TOKEN"]
    assert not any("sentinel-telegram" in value for value in env.values())


def test_has_no_telegram_options_without_an_allow_id(tmp_path):
    studio = Studio(tmp_path)
    studio.dot_env()
    studio.host_env("PRIORITY_TELEGRAM_USER=some_user")
    studio.run(0)
    assert "--telegram-allow" not in studio.options()
    assert "--telegram-all-jobs" not in studio.options()


def test_allows_the_telegram_id_of_host_env(tmp_path):
    studio = Studio(tmp_path)
    studio.host_env("PRIORITY_TELEGRAM_ALLOW=4242")
    studio.run(0)
    assert studio.options()["--telegram-allow"] == "4242"
    assert "--telegram-all-jobs" not in studio.options()


def test_sends_all_jobs_to_the_telegram_user_of_host_env(tmp_path):
    studio = Studio(tmp_path)
    studio.host_env("PRIORITY_TELEGRAM_ALLOW=4242", "PRIORITY_TELEGRAM_USER=some_user")
    studio.run(0)
    assert studio.options()["--telegram-allow"] == "4242"
    assert studio.options()["--telegram-all-jobs"] == "some_user"


def test_passes_the_report_time_of_host_env_with_the_telegram_id(tmp_path):
    studio = Studio(tmp_path)
    studio.host_env("PRIORITY_TELEGRAM_ALLOW=4242", "PRIORITY_REPORT_AT=07:00")
    studio.run(0)
    assert studio.options()["--report-at"] == "07:00"


def test_passes_no_report_time_without_a_telegram_id(tmp_path):
    studio = Studio(tmp_path)
    studio.host_env("PRIORITY_REPORT_AT=07:00")
    studio.run(0)
    assert "--report-at" not in studio.options()


def test_exports_ollama_and_registry_provider_keys_from_dot_env(tmp_path):
    studio = Studio(tmp_path)
    (studio.root / ".env").write_bytes(
        (
            DOT_ENV
            + "OLLAMA_API_KEY='sentinel-ollama'\n"
            + 'export CLAUDE_CODE_OAUTH_TOKEN="sentinel-claude-oauth"\r\n'
            + "AWS_BEARER_TOKEN_BEDROCK=sentinel-bedrock\n"
        ).encode()
    )
    studio.run(0)
    env = studio.env()
    assert env.get("OPENROUTER_API_KEY") == "sentinel-openrouter"
    assert env.get("NVIDIA_API_KEY") == "sentinel-nvidia"
    assert env.get("OLLAMA_API_KEY") == "sentinel-ollama"
    assert env.get("CLAUDE_CODE_OAUTH_TOKEN") == "sentinel-claude-oauth"
    assert env.get("AWS_BEARER_TOKEN_BEDROCK") == "sentinel-bedrock"
