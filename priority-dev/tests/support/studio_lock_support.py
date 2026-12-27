"""A real flock for the studio script tests, and FIFOs that order two runs without a sleep."""

import os
import select
from pathlib import Path

# flock(1) is not on every laptop. This one takes a real flock(2) lock on the descriptor that the script
# names, and it writes each wait to $HOME/events.
FLOCK = """#!/bin/bash
exec /usr/bin/perl -e 'use Fcntl qw(:flock); open(my $lock, ">&=", $ARGV[0]) or die "flock: $!";
  exit if flock($lock, LOCK_EX | LOCK_NB);
  open(my $events, ">>", "$ENV{HOME}/events") or die "events: $!"; print $events "waits\\n"; close $events;
  flock($lock, LOCK_EX) or die "flock: $!"' "$@"
"""


def fake_flock(folder: Path) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "flock").write_text(FLOCK)
    (folder / "flock").chmod(0o755)


class Fifo:
    def __init__(self, path: Path):
        os.mkfifo(path)
        # Read and write, so that no open of this FIFO waits for the other end.
        self.fd = os.open(path, os.O_RDWR)

    def line(self) -> str:
        line = b""
        while not line.endswith(b"\n"):
            assert select.select([self.fd], [], [], 10)[0], f"no line after {line!r}"
            line += os.read(self.fd, 1)
        return line.decode().strip()

    def send(self, lines: int = 1) -> None:
        os.write(self.fd, b"\n" * lines)
