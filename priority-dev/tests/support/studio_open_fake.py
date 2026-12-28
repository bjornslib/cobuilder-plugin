"""One fake program for the open.sh tests. The name of its copy says which one it is: ssh, lightning, curl, or
a tool that the laptop must not need. $FAKE_DIR holds config.json, the call log, and the FIFOs of the test."""

import json
import os
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

FAKE = Path(os.environ["FAKE_DIR"])
SIDE = os.environ.get("FAKE_SIDE", "laptop")
CONFIG = json.loads((FAKE / "config.json").read_text())


def log(prog: str, args: list[str], **extra) -> None:
    with (FAKE / "calls.jsonl").open("a") as calls:
        calls.write(json.dumps({"prog": prog, "args": args, "side": SIDE, **extra}) + "\n")


def count(key: str) -> int:
    with (FAKE / f"count.{key}").open("a+") as file:
        file.write(".")
        file.seek(0)
        return len(file.read())


def tell(line: str) -> None:
    with (FAKE / "events").open("w") as events:
        events.write(line + "\n")


def wait(fifo: str) -> None:
    fd = os.open(FAKE / fifo, os.O_RDONLY)
    while os.read(fd, 1) != b"\n":
        pass
    os.close(fd)


class Page(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"page")

    def log_message(self, *args):
        pass


def tunnel(spec: str) -> None:
    if CONFIG["forward"] == "refused":
        sys.exit(255)
    if CONFIG["gated"]:
        (FAKE / "tunnel.started").touch()
        tell("tunnel")
        wait("open")
    try:
        server = ThreadingHTTPServer(("127.0.0.1", int(spec.split(":")[1])), Page)
    except OSError:
        wait("open")  # a real ssh fails here only after it has logged in
        sys.exit(255)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    if CONFIG["gated"]:
        tell("listening")
    wait("end")
    sys.exit(0)


def ssh(args: list[str]) -> None:
    options, flags, at = {}, set(), 0
    while at < len(args) and args[at].startswith("-"):
        flag, value = args[at][:2], args[at][2:]
        if flag[1] in "oLilpFE":
            if not value:
                at += 1
                value = args[at]
            options.setdefault(flag, []).append(value)
        else:
            flags.update(args[at][1:])
        at += 1
    destination, command = args[at], args[at + 1 :]
    log("ssh", args, destination=destination, tunnel="N" in flags, options=options)
    if count("ssh") <= CONFIG["ssh_refused"]:
        sys.exit(255)
    if "N" in flags:
        tunnel(options["-L"][0])
    home = str(FAKE / "studio")
    env = {**os.environ, "HOME": home, "FAKE_SIDE": "studio", "PATH": f"{FAKE}/studio-bin:/usr/bin:/bin"}
    os.chdir(home)
    os.execve("/bin/bash", ["bash", "-c", " ".join(command)], env)


def studio_curl(args: list[str]) -> None:
    """The host on the studio: it answers on state/web.sock after `curl_fails` tries."""
    socket = Path(args[args.index("--unix-socket") + 1]) if "--unix-socket" in args else Path("none")
    served = Path(os.environ["HOME"]) / "priority-dev-vision" / "state" / "web.sock"
    ready = socket.resolve() == served.resolve() and count("studio_curl") > CONFIG["curl_fails"]
    log("curl", args, ready=ready)
    for flag, format_ in zip(args, args[1:]):
        if flag in ("-w", "--write-out"):
            print(format_.replace("%{http_code}", "200" if ready else "000"), end="")
    sys.exit(0 if ready else 7)


def laptop_curl(args: list[str]) -> None:
    log("curl", args)
    if CONFIG["offline"]:
        sys.exit(7)
    code = subprocess.run(["/usr/bin/curl", *args]).returncode
    # A look at the port before the tunnel starts is not held.
    if code and (FAKE / "tunnel.started").exists() and count("refused") == 1:
        tell("refused")
        wait("go")
    sys.exit(code)


def lightning(args: list[str]) -> None:
    team = args[args.index("--teamspace") + 1] if "--teamspace" in args else os.environ.get("LIGHTNING_TEAMSPACE")
    if args[:2] == ["studio", "get"]:
        statuses = CONFIG["statuses"]
        status = "running" if (FAKE / "started").exists() else statuses[min(count("get"), len(statuses)) - 1]
        log("lightning", args, team=team, status=status)
        print(status)
    elif args[:2] == ["studio", "start"] and "--teamspace" not in args:  # the real start has no such flag
        log("lightning", args, team=team)
        (FAKE / "started").touch()
    else:
        log("lightning", args, team=team)
        sys.exit(2)


def main() -> None:
    name, args = Path(sys.argv[0]).name, sys.argv[1:]
    if name == "ssh":
        ssh(args)
    elif name == "lightning":
        lightning(args)
    elif name == "curl":
        (studio_curl if SIDE == "studio" else laptop_curl)(args)
    else:
        log(name, args)


main()
