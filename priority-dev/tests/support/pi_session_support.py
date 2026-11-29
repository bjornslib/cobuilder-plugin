"""Helpers for the slice 6 tests, the Pi and OMP adapter. No test here makes a model call.

The session shape that these helpers build is the one of the Pi and OMP session files (JSONL):

- A `session` line holds `id` and `cwd`. OMP writes a `title` line before it.
- Every other line is an entry with `type`, `id`, and `parentId`. A `message` entry holds its role and its
  content under the key `message`: `{"role": "user", "content": ...}`. An assistant `content` is a list of
  `text`, `thinking`, and `toolCall` blocks (`id`, `name`, `arguments`). A `toolResult` message holds
  `toolCallId`, `toolName`, a list of `text` blocks in `content`, and `isError`.
- `compaction` and `branch_summary` entries hold their text in `summary`.
"""
from __future__ import annotations

import json
from pathlib import Path

from brief_support import FIXTURES, require, text_block  # noqa: F401  (re-exported for the slice 6 tests)

PI_FIXTURES = FIXTURES / "pi"
OMP_FIXTURES = FIXTURES / "omp"
STAMP = "2026-11-29T06:19:35.669Z"


def title_line() -> dict:
    return {"type": "title", "v": 1, "title": "", "updatedAt": STAMP, "pad": " " * 40}


def session_line(session_id: str, cwd: str = "/work/example-project") -> dict:
    return {"type": "session", "version": 3, "id": session_id, "timestamp": STAMP, "cwd": cwd}


def entry(kind: str, entry_id: str, parent: str | None, **fields) -> dict:
    return {"type": kind, "id": entry_id, "parentId": parent, "timestamp": STAMP, **fields}


def message(entry_id: str, parent: str | None, role: str, content, **fields) -> dict:
    return entry("message", entry_id, parent, message={"role": role, "content": content, **fields})


def user(entry_id: str, parent: str | None, content) -> dict:
    """A user message. The content is a str, or a list of blocks."""
    return message(entry_id, parent, "user", content if isinstance(content, str) else list(content))


def assistant(entry_id: str, parent: str | None, *blocks: dict, stop: str = "stop") -> dict:
    return message(entry_id, parent, "assistant", list(blocks), stopReason=stop)


def tool_result(entry_id: str, parent: str | None, call_id: str, tool: str, *texts: str, error: bool = False) -> dict:
    return message(entry_id, parent, "toolResult", [text_block(t) for t in texts],
                   toolCallId=call_id, toolName=tool, isError=error)


def thinking_block(text: str) -> dict:
    return {"type": "thinking", "thinking": text, "summary": True}


def call_block(call_id: str, name: str, arguments: dict) -> dict:
    return {"type": "toolCall", "id": call_id, "name": name, "arguments": arguments}


def compaction(entry_id: str, parent: str | None, summary: str, first_kept: str) -> dict:
    return entry("compaction", entry_id, parent, summary=summary, firstKeptEntryId=first_kept, tokensBefore=12000)


def branch_summary(entry_id: str, parent: str | None, summary: str, from_id: str) -> dict:
    return entry("branch_summary", entry_id, parent, fromId=from_id, summary=summary)


def custom(entry_id: str, parent: str | None, custom_type: str, data) -> dict:
    return entry("custom", entry_id, parent, customType=custom_type, data=data)


def custom_message(entry_id: str, parent: str | None, custom_type: str, content: str) -> dict:
    return entry("custom_message", entry_id, parent, customType=custom_type, content=content, display=True)


def model_change(entry_id: str, parent: str | None) -> dict:
    return entry("model_change", entry_id, parent, provider="test", modelId="test-model-1")


def model_usage(entry_id: str, parent: str | None) -> dict:
    return entry("model_usage", entry_id, parent, purpose="composer-prediction", stopReason="aborted")


def write_session(path: Path, *lines: dict) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("".join(json.dumps(line) + "\n" for line in lines))
    return path


def pi_adapter():
    return require("priority.transcripts.from_pi")


def read_pi(path: Path):
    """The priority transcript of a Pi or OMP file. Any error of the read is an assertion failure."""
    api = require("priority.transcripts")
    try:
        return api.read_transcript(path)
    except Exception as exc:  # noqa: BLE001 (the red state raises SessionFileError)
        raise AssertionError(f"read_transcript cannot read {path.name}: {type(exc).__name__}: {exc}") from exc


def kinds(items, *, skip=("ToolResultsRecord",)) -> list[str]:
    """The class names of the records in order, without the tool-results records."""
    return [type(item).__name__ for item in items if type(item).__name__ not in skip]


def results_of(items) -> dict[str, tuple[str, bool]]:
    merged: dict[str, tuple[str, bool]] = {}
    for item in items:
        if type(item).__name__ == "ToolResultsRecord":
            merged.update(item.results)
    return merged


def everything(items) -> str:
    """All text of the records as one string, for a marker check."""
    return repr(items)
