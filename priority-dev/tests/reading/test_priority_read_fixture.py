"""Slice 14, E6: the Python half of the `priority_read` cross-check.

Contract, per `epic-E6-design.md` (slice 14 detail) and `contracts.md` ("The `priority_read` tool"):

- `fixtures/made-up/pi/priority-read-call.jsonl` is a made-up Pi session. It holds a `toolCall` named
  `priority_read` and a `toolResult` whose `toolName` is `priority_read`. The TypeScript test of the tool reads the
  same file and checks the name against `PRIORITY_READ_TOOL`.
- `read_transcript` and `build_brief` on that file give no brief item, and no text of the brief, that holds the call
  or its result.
- The brief of the stop that holds the call is byte-equal to the brief of the same file with the two records removed.
- The name that the adapter drops is the name that the TypeScript tool is registered under. A rename on one side
  fails here.
"""
from __future__ import annotations

import json
import re

import pytest

from brief_support import PRIORITY_DEV, brief_api, require
from pi_session_support import PI_FIXTURES, read_pi, write_session

FIXTURE = PI_FIXTURES / "priority-read-call.jsonl"
TOOL_FILE = PRIORITY_DEV / "hosts" / "pi" / "priority_read_tool.ts"
NEVER = ["priority_read", "PRIORITY-READ-CALL-MARKER", "PRIORITY-READ-RESULT-MARKER"]
STOPS = [1, 2]


def lines_of(path) -> list[dict]:
    return [json.loads(line) for line in path.read_text().splitlines() if line.strip()]


def brief_of(path, stop):
    brief = brief_api().build_brief(read_pi(path), stop)
    assert type(brief).__name__ == "StopBrief", f"expected a StopBrief, got {brief!r}"
    return brief


def message_of(entry: dict) -> dict:
    return entry.get("message") or {}


def call_and_result(lines: list[dict]) -> tuple[dict, dict]:
    calls = [b for e in lines if message_of(e).get("role") == "assistant"
             for b in message_of(e).get("content", []) if isinstance(b, dict) and b.get("type") == "toolCall"
             and b.get("name") == "priority_read"]
    results = [e for e in lines if message_of(e).get("role") == "toolResult"
               and message_of(e).get("toolName") == "priority_read"]
    assert len(calls) == 1, f"the fixture holds one priority_read call, found {len(calls)}"
    assert len(results) == 1, f"the fixture holds one priority_read result, found {len(results)}"
    return calls[0], results[0]


def test_the_fixture_holds_one_call_and_its_result():
    call, result = call_and_result(lines_of(FIXTURE))
    assert message_of(result)["toolCallId"] == call["id"]


@pytest.mark.parametrize("stop", STOPS)
def test_no_brief_item_holds_the_priority_read_call_or_its_result(stop):
    brief = brief_of(FIXTURE, stop)
    for item in brief.items:
        assert not any(mark in repr(item) for mark in NEVER), f"stop {stop}: an item holds the call or its result: {item!r}"
    text = brief.for_model()
    for mark in NEVER:
        assert mark not in text, f"stop {stop}: the brief text holds {mark!r}"


def test_the_brief_of_the_stop_after_the_call_has_the_items_around_it():
    brief = brief_of(FIXTURE, 2)
    assert [item.type for item in brief.items] == ["text", "tool"]
    assert brief.items[1].tool == "bash"
    assert brief.final.strip() == "The retry is in place and four tests pass."


@pytest.mark.parametrize("stop", STOPS)
def test_the_brief_equals_the_brief_of_the_file_without_the_two_records(tmp_path, stop):
    lines = lines_of(FIXTURE)
    call, result = call_and_result(lines)
    call_entry = next(e for e in lines if call in message_of(e).get("content", []))
    kept = []
    for entry in lines:
        if entry is call_entry or entry is result:
            continue
        if entry.get("parentId") == result["id"]:
            entry = {**entry, "parentId": call_entry["parentId"]}
        kept.append(entry)
    assert len(kept) == len(lines) - 2
    stripped = write_session(tmp_path / "without-call.jsonl", *kept)

    with_call = brief_of(FIXTURE, stop).for_model().encode()
    without = brief_of(stripped, stop).for_model().encode()
    assert with_call == without, f"stop {stop}: the two records change the brief"


def test_the_adapter_drops_the_name_that_the_typescript_tool_is_registered_under():
    adapter = require("priority.transcripts.from_pi")
    call, result = call_and_result(lines_of(FIXTURE))
    assert call["name"] == adapter.DROPPED_TOOL
    assert message_of(result)["toolName"] == adapter.DROPPED_TOOL

    assert TOOL_FILE.is_file(), f"{TOOL_FILE} must exist: the tool is registered under the dropped name"
    found = re.search(r"export const PRIORITY_READ_TOOL\s*=\s*['\"]([^'\"]+)['\"]", TOOL_FILE.read_text())
    assert found, "priority_read_tool.ts exports PRIORITY_READ_TOOL as a string literal"
    assert found.group(1) == adapter.DROPPED_TOOL
