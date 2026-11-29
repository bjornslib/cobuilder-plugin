"""Names the host dialect of a session file from its header."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Iterator, Literal

from priority.transcripts.priority_dev_transcript_writer import Dialect


class SessionFileError(ValueError):
    """A session file that holds no record to name a dialect."""


def json_lines(path: Path) -> Iterator[dict]:
    """The JSON object lines of a file, in order. A blank or non-JSON line is skipped."""
    for line in path.read_text(errors="replace").splitlines():
        text = line.strip()
        if not text:
            continue
        try:
            record = json.loads(text)
        except json.JSONDecodeError:
            continue
        if isinstance(record, dict):
            yield record


def _header(path: Path) -> dict:
    """The first record that is not a leading `type: "title"` line."""
    for record in json_lines(path):
        if record.get("type") != "title":
            return record
    raise SessionFileError(f"{path} holds no session record")


def host_transcript_dialect(path: Path) -> Dialect:
    """Name the dialect from the header: `type == "session"` is `"pi"`, anything else `"claude-code"`."""
    return "pi" if _header(path).get("type") == "session" else "claude-code"


def host_name(path: Path, dialect: Dialect) -> Literal["claude-code", "pi", "omp"]:
    """Name the host program: `"omp"` when a `title` line leads a `"pi"` file."""
    if dialect != "pi":
        return "claude-code"
    first = next(json_lines(path), None)
    return "omp" if first is not None and first.get("type") == "title" else "pi"
