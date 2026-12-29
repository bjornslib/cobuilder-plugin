"""Reads a Claude Code session into priority records."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, NamedTuple

from priority.transcripts.priority_dev_transcript_writer import (
    AgentRecord,
    ClientRecord,
    HumanRecord,
    ToolResultsRecord,
    TranscriptRecord,
)

# A Bash call of these commands and its result never reach the next brief.
DROP_COMMAND_PREFIXES = ("priority read", "uv run priority read")


class Branch(NamedTuple):
    session_id: str
    leaf_id: str | None
    items: list[TranscriptRecord]


def read_records(path: Path) -> list[dict[str, Any]]:
    """Read user and assistant JSONL records, skipping sidechains and meta."""
    records: list[dict[str, Any]] = []
    for line in path.read_text(errors="replace").splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            r = json.loads(line)
        except json.JSONDecodeError:
            continue
        if r.get("isSidechain") or r.get("isMeta"):
            continue
        if r.get("type") in ("user", "assistant"):
            records.append(r)
    return records


def collect_tool_results(record: dict[str, Any]) -> dict[str, tuple[str, bool]]:
    """Index the tool results of one user record by tool_use_id -> (content, is_error)."""
    tool_results: dict[str, tuple[str, bool]] = {}
    content = (record.get("message") or {}).get("content")
    if isinstance(content, list):
        for b in content:
            if isinstance(b, dict) and b.get("type") == "tool_result":
                tid = b.get("tool_use_id", "")
                cnt = b.get("content", "")
                if isinstance(cnt, list):
                    cnt = "".join(x.get("text", "") for x in cnt if isinstance(x, dict))
                elif not isinstance(cnt, str):
                    cnt = str(cnt) if cnt is not None else ""
                tool_results[tid] = (cnt, bool(b.get("is_error", False)))
    return tool_results


def _is_dropped_call(block: dict[str, Any]) -> bool:
    """True for a Bash tool use of a dropped command."""
    if block.get("type") != "tool_use" or block.get("name") != "Bash":
        return False
    command = (block.get("input") or {}).get("command", "")
    return isinstance(command, str) and command.strip().startswith(DROP_COMMAND_PREFIXES)


def _dropped_ids(records: list[dict[str, Any]]) -> frozenset[str]:
    """The ids of every dropped Bash call."""
    ids: set[str] = set()
    for r in records:
        if r.get("type") != "assistant":
            continue
        content = (r.get("message") or {}).get("content")
        if not isinstance(content, list):
            continue
        for b in content:
            if isinstance(b, dict) and _is_dropped_call(b):
                tid = b.get("id")
                if isinstance(tid, str) and tid:
                    ids.add(tid)
    return frozenset(ids)


def _extract_blocks(content: Any, mid: str, seen: dict[str, set[tuple[Any, ...]]],
                    dropped: frozenset[str]) -> list[dict[str, Any]]:
    blocks = [{"type": "text", "text": content}] if isinstance(content, str) else []
    if isinstance(content, list):
        blocks = [b for b in content if isinstance(b, dict)]
    if mid not in seen:
        seen[mid] = set()
    new_blocks = []
    for b in blocks:
        if b.get("id") in dropped:
            continue
        inp = json.dumps(b.get("input"), sort_keys=True) if b.get("input") is not None else None
        b_key = (b.get("type"), b.get("id"), b.get("name"), inp, b.get("text"))
        if b_key not in seen[mid]:
            seen[mid].add(b_key)
            new_blocks.append(b)
    return new_blocks


def _user_records(record: dict[str, Any], dropped: frozenset[str]) -> list[TranscriptRecord]:
    """The tool-results record before the human record of one user record, when it holds each."""
    content = (record.get("message") or {}).get("content")
    if isinstance(content, str):
        return [HumanRecord(text=content)]
    if not isinstance(content, list):
        return []
    texts = [b.get("text", "") for b in content if isinstance(b, dict) and b.get("type") == "text"]
    holds_results = any(isinstance(b, dict) and b.get("type") == "tool_result" for b in content)
    results = {tid: found for tid, found in collect_tool_results(record).items() if tid not in dropped}
    records: list[TranscriptRecord] = []
    if results:
        records.append(ToolResultsRecord(results=results))
    if texts or not holds_results:
        records.append(HumanRecord(text="\n".join(texts)))
    return records


def classify_records(records: list[dict[str, Any]],
                     dropped: frozenset[str] = frozenset(), ids: list[str] | None = None) -> list[TranscriptRecord]:
    """Classify records into human, client, agent, and tool-results priority records.
    `ids` receives the entry id of each one."""
    classified: list[TranscriptRecord] = []
    seen_blocks: dict[str, set[tuple[Any, ...]]] = {}

    for r in records:
        t = r.get("type")
        msg = r.get("message") or {}
        mid = msg.get("id") or r.get("uuid") or str(len(classified))
        content = msg.get("content")
        before = len(classified)

        if t == "user":
            classified.extend(_user_records(r, dropped))
        elif t == "assistant":
            model = msg.get("model", "")
            is_synthetic = (model == "<synthetic>") or bool(r.get("isApiErrorMessage"))
            if is_synthetic:
                txt = content if isinstance(content, str) else ""
                if isinstance(content, list):
                    txt = "\n".join(b.get("text", "") for b in content if isinstance(b, dict) and b.get("type") == "text")
                classified.append(ClientRecord(text=txt))
            else:
                new_blocks = _extract_blocks(content, mid, seen_blocks, dropped)
                if new_blocks:
                    classified.append(AgentRecord(mid=mid, blocks=tuple(new_blocks)))
        if ids is not None:
            ids.extend([r.get("uuid") or mid] * (len(classified) - before))

    return classified


def records(path: Path) -> Branch:
    return records_with_ids(path)[0]


def records_with_ids(path: Path) -> tuple[Branch, tuple[str, ...]]:
    """Read a Claude Code file: the file stem names the session, and it has no leaf.
    Beside the branch is the entry id of each item."""
    raw = read_records(path)
    ids: list[str] = []
    items = classify_records(raw, _dropped_ids(raw), ids)
    return Branch(session_id=path.stem, leaf_id=None, items=items), tuple(ids)
