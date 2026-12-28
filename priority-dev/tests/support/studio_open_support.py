"""A laptop and a studio HOME for the open.sh tests, with the fakes of studio_open_fake.py on the PATH."""

import json
import os
import select
import signal
import socket
import subprocess
import sys
from http.server import BaseHTTPRequestHandler
from pathlib import Path

from studio_lock_support import Fifo

SCRIPT = Path(__file__).resolve().parents[2] / "tools" / "machines" / "lightning_studio" / "open.sh"
FAKE_SOURCE = Path(__file__).with_name("studio_open_fake.py")
TOKEN = "page-token-sentinel-5d1e8b4a"
LAPTOP_TOOLS = ["ssh", "lightning", "curl", "node", "npm", "npx", "uv", "tmux", "open", "xdg-open"]


class Page(BaseHTTPRequestHandler):
    """A program of the laptop that holds the page port."""

    def do_GET(self):
        self.send_response(200)
        self.end_headers()

    def log_message(self, *args):
        pass


def free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


class Studio:
    def __init__(self, root: Path):
        self.fake = root / "fake"
        self.laptop = root / "laptop"
        self.root = self.fake / "studio" / "priority-dev-vision"
        self.state = self.root / "state"
        self.port = free_port()
        self.processes: list[subprocess.Popen] = []
        self.config = {
            "statuses": ["running"],
            "ssh_refused": 0,
            "curl_fails": 0,
            "forward": "works",
            "gated": False,
            "offline": False,
        }
        self.state.mkdir(parents=True)
        self.laptop.mkdir()
        (self.state / "page-token").write_text(f"{TOKEN}\n")
        program = self.fake / "program"
        program.write_text(f"#!{sys.executable}\n{FAKE_SOURCE.read_text()}")
        program.chmod(0o755)
        for folder, names in (("laptop-bin", LAPTOP_TOOLS), ("studio-bin", ["curl"])):
            (self.fake / folder).mkdir()
            for name in names:
                (self.fake / folder / name).symlink_to(program)
        self.events, self.open, self.go, self.end = (Fifo(self.fake / n) for n in ("events", "open", "go", "end"))

    def start(self, **env: str | None) -> subprocess.Popen:
        """Run open.sh. A None value leaves that variable unset."""
        assert SCRIPT.is_file(), f"no script at {SCRIPT}"
        (self.fake / "config.json").write_text(json.dumps(self.config))
        settings = {
            "HOME": str(self.laptop),
            "PATH": f"{self.fake}/laptop-bin:/usr/bin:/bin",
            "FAKE_DIR": str(self.fake),
            "PRIORITY_RETRY_PAUSE": "0",
            "PRIORITY_PAGE_PORT": str(self.port),
            **env,
        }
        process = subprocess.Popen(
            ["/bin/bash", str(SCRIPT)],
            env={name: value for name, value in settings.items() if value is not None},
            cwd=self.laptop,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            start_new_session=True,
        )
        self.processes.append(process)
        return process

    def stop(self) -> None:
        """Kill each run with its tunnel."""
        for process in self.processes:
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except (ProcessLookupError, PermissionError):
                pass
            process.wait()

    def address(self, port: int | None = None) -> str:
        return f"http://127.0.0.1:{port or self.port}/#token={TOKEN}"

    def socket_path(self) -> Path:
        return (self.state / "web.sock").resolve()

    def calls(self, prog: str | None = None, side: str = "laptop") -> list[dict]:
        log = self.fake / "calls.jsonl"
        lines = log.read_text().splitlines() if log.exists() else []
        calls = [json.loads(line) for line in lines]
        return [call for call in calls if call["side"] == side and prog in (None, call["prog"])]

    def all_arguments(self) -> list[str]:
        return [arg for side in ("laptop", "studio") for call in self.calls(side=side) for arg in call["args"]]

    def tunnels(self) -> list[dict]:
        return [call for call in self.calls("ssh") if call["tunnel"]]


def printed(process: subprocess.Popen) -> str:
    """The stdout that is there now."""
    fd = process.stdout.fileno()
    text = b""
    while select.select([fd], [], [], 0)[0] and (chunk := os.read(fd, 4096)):
        text += chunk
    return text.decode()


def output_until(process: subprocess.Popen, wanted: str) -> str:
    """The stdout up to `wanted`."""
    fd = process.stdout.fileno()
    text = b""
    while wanted.encode() not in text:
        assert select.select([fd], [], [], 30)[0], f"no {wanted!r} in {text!r}"
        chunk = os.read(fd, 4096)
        if not chunk:
            process.wait(timeout=10)
            raise AssertionError(f"ended with {process.returncode} and {text!r}: {process.stderr.read().decode()}")
        text += chunk
    return text.decode()


def finish(process: subprocess.Popen) -> subprocess.CompletedProcess:
    out, err = process.communicate(timeout=60)
    return subprocess.CompletedProcess(process.args, process.returncode, out.decode(), err.decode())
