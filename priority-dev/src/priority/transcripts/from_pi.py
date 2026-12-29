"""Reads the active branch of a Pi or OMP session into priority records."""
from __future__ import annotations

from pathlib import Path
from typing import Any

from priority.transcripts.from_claude_code import Branch
from priority.transcripts.host_transcript_dialect import SessionFileError, json_lines
from priority.transcripts.priority_dev_transcript_writer import (
    AgentRecord,
    HumanRecord,
    SummaryRecord,
    ToolResultsRecord,
    TranscriptRecord,
)

# A call of this tool and its result never reach the next brief.
DROPPED_TOOL = "priority_read"
LEAF_TYPES = ("message", "compaction", "branch_summary")


def _active_path(entries: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The entries from the root to the leaf: the last message, compaction, or branch summary in file order."""
    by_id = {e["id"]: e for e in entries if isinstance(e.get("id"), str)}
    leaf = next((e for e in reversed(entries) if e.get("type") in LEAF_TYPES), None)
    path: list[dict[str, Any]] = []
    seen: set[str] = set()
    current = leaf
    while current is not None and current.get("id") not in seen:
        seen.add(current.get("id"))
        path.append(current)
        current = by_id.get(current.get("parentId"))
    path.reverse()
    return path


def _text(content: Any, joiner: str = "\n") -> str:
    """The text blocks of a message content, or the content itself when it is a string."""
    if isinstance(content, str):
        return content
    if not isinstance(content, list):
        return ""
    return joiner.join(b.get("text", "") for b in content if isinstance(b, dict) and b.get("type") == "text")


def _dropped_call_ids(path: list[dict[str, Any]]) -> frozenset[str]:
    """The ids of every dropped tool call on the path."""
    ids: set[str] = set()
    for entry in path:
        message = entry.get("message") or {}
        content = message.get("content")
        if entry.get("type") == "message" and message.get("role") == "assistant" and isinstance(content, list):
            ids.update(b["id"] for b in content if isinstance(b, dict) and b.get("type") == "toolCall"
                       and b.get("name") == DROPPED_TOOL and isinstance(b.get("id"), str))
    return frozenset(ids)


def _agent_blocks(content: Any) -> list[dict[str, Any]]:
    """The text and tool-use blocks of an assistant message. Thinking and dropped calls are left out."""
    blocks: list[dict[str, Any]] = []
    for b in content if isinstance(content, list) else []:
        if not isinstance(b, dict):
            continue
        if b.get("type") == "text" and b.get("text", "").strip():
            blocks.append({"type": "text", "text": b["text"]})
        elif b.get("type") == "toolCall" and b.get("name") != DROPPED_TOOL:
            blocks.append({"type": "tool_use", "id": b.get("id"), "name": b.get("name"),
                           "input": b.get("arguments")})
    return blocks


def _message_record(entry: dict[str, Any], dropped: frozenset[str]) -> TranscriptRecord | None:
    """The priority record of one message entry, or None for a dropped one."""
    message = entry.get("message") or {}
    role, content = message.get("role"), message.get("content")
    if role == "user":
        return HumanRecord(text=_text(content))
    if role == "assistant":
        blocks = _agent_blocks(content)
        return AgentRecord(mid=entry["id"], blocks=tuple(blocks)) if blocks else None
    if role == "toolResult":
        call_id = message.get("toolCallId")
        if not call_id or call_id in dropped or message.get("toolName") == DROPPED_TOOL:
            return None
        return ToolResultsRecord(results={call_id: (_text(content), bool(message.get("isError", False)))})
    return None


def _records(path: list[dict[str, Any]]) -> list[tuple[str, TranscriptRecord]]:
    """Each priority record of the path with the id of its entry."""
    dropped = _dropped_call_ids(path)
    items: list[tuple[str, TranscriptRecord]] = []
    for entry in path:
        kind = entry.get("type")
        record = (_message_record(entry, dropped) if kind == "message"
                  else SummaryRecord(text=entry.get("summary", "")) if kind in ("compaction", "branch_summary")
                  else None)
        if record is not None:
            items.append((entry["id"], record))
    return items


def records(path: Path) -> Branch:
    return records_with_ids(path)[0]


def records_with_ids(path: Path) -> tuple[Branch, tuple[str, ...]]:
    """Read a Pi or OMP file: the `session` line names the session, and the last written leaf names the branch.
    Beside the branch is the entry id of each item."""
    entries = list(json_lines(path))
    header = next((e for e in entries if e.get("type") == "session"), None)
    if header is None or not isinstance(header.get("id"), str):
        raise SessionFileError(f"{path} holds no session line with an id")
    active = _active_path(entries)
    found = _records(active)
    branch = Branch(session_id=header["id"], leaf_id=active[-1]["id"] if active else None,
                    items=[record for _, record in found])
    return branch, tuple(record_id for record_id, _ in found)
