"""Slice 6, E2: dropping the `priority_read` trace leaves the brief exactly as it would be without that trace.

The slice row says a `priority_read` tool call and its result do not reach the brief, and E6 slice 14 relies on
"the next brief of that session leaves the call out". So the brief of a session that holds the call and its
result must equal, byte for byte, the brief of the same session with the call and its result cut out. The cut
removes the `toolCall` block of the call and the `toolResult` entry of the result. The entry that followed the
result takes the parent of the result, so the branch stays whole.
"""
from __future__ import annotations

import json

import pytest

from brief_support import brief_api
from pi_session_support import OMP_FIXTURES, PI_FIXTURES, read_pi, write_session

TRACE_TOOL = "priority_read"

# (fixture file, stops to compare). Each file has its `priority_read` call in the stop that the second item lists.
SESSIONS = {
    "pi": (PI_FIXTURES / "branched-session.jsonl", [1, 2, None]),
    "omp": (OMP_FIXTURES / "session.jsonl", [1, None]),
}
CASES = [(host, stop) for host, (_, stops) in SESSIONS.items() for stop in stops]


def lines_of(path) -> list[dict]:
    return [json.loads(line) for line in path.read_text().splitlines() if line.strip()]


def trace_call_ids(lines: list[dict]) -> set[str]:
    ids: set[str] = set()
    for line in lines:
        message = line.get("message") or {}
        content = message.get("content")
        if message.get("role") == "assistant" and isinstance(content, list):
            ids.update(b["id"] for b in content if b.get("type") == "toolCall" and b.get("name") == TRACE_TOOL)
    return ids


def without_trace(lines: list[dict]) -> list[dict]:
    """The same session with the `priority_read` calls and their results cut out, and the parents relinked."""
    call_ids = trace_call_ids(lines)
    cut = {line["id"]: line.get("parentId") for line in lines
           if (line.get("message") or {}).get("role") == "toolResult"
           and (line["message"].get("toolCallId") in call_ids or line["message"].get("toolName") == TRACE_TOOL)}
    kept: list[dict] = []
    for line in lines:
        if line.get("id") in cut:
            continue
        line = json.loads(json.dumps(line))
        parent = line.get("parentId")
        while parent in cut:
            parent = cut[parent]
        if "parentId" in line:
            line["parentId"] = parent
        content = (line.get("message") or {}).get("content")
        if line.get("type") == "message" and isinstance(content, list):
            line["message"]["content"] = [b for b in content
                                          if not (b.get("type") == "toolCall" and b.get("name") == TRACE_TOOL)]
        kept.append(line)
    return kept


def model_text(path, stop) -> str:
    brief = brief_api().build_brief(read_pi(path), stop)
    assert type(brief).__name__ == "StopBrief", f"expected a StopBrief, got {brief!r}"
    return brief.for_model()


@pytest.mark.parametrize(("host", "stop"), CASES)
def test_the_brief_equals_the_brief_of_the_session_without_the_priority_read_trace(tmp_path, host, stop):
    source = SESSIONS[host][0]
    lines = lines_of(source)
    cut = without_trace(lines)
    assert trace_call_ids(lines), f"the {host} fixture holds no {TRACE_TOOL} call"
    assert not trace_call_ids(cut) and TRACE_TOOL not in json.dumps(cut), "the cut left a trace in the session"
    assert len(cut) < len(lines), "the cut removed no entry"
    cut_path = write_session(tmp_path / source.name, *cut)
    assert model_text(source, stop) == model_text(cut_path, stop)
