"""Slice 5, E2: the priority transcript writer.

Contract, per `03-program-design.md` and `epic-E2-design.md`:

- `Dialect` is `"claude-code" | "pi"`.
- `HumanRecord(text)`, `ClientRecord(text)`, `AgentRecord(mid, blocks)`, and
  `ToolResultsRecord(results)` are frozen records that compare by value.
- `write(dialect, session_id, leaf_id, records)` builds a `PriorityTranscript` in memory:
  the dialect, the session id, the leaf id, and the records in the order given, as a tuple.
  It takes no path and writes no file.
"""
from __future__ import annotations

import dataclasses
import inspect
from typing import get_args

import pytest

from brief_support import require


def writer():
    return require("priority.transcripts.priority_dev_transcript_writer")


def test_dialect_holds_two_values():
    w = writer()
    assert set(get_args(w.Dialect)) == {"claude-code", "pi"}


def test_the_record_types_are_dataclasses_with_the_contract_fields():
    w = writer()
    for cls, names in (
        (w.HumanRecord, ["text"]),
        (w.ClientRecord, ["text"]),
        (w.AgentRecord, ["mid", "blocks"]),
        (w.ToolResultsRecord, ["results"]),
    ):
        assert dataclasses.is_dataclass(cls), f"{cls.__name__} is not a dataclass"
        assert [f.name for f in dataclasses.fields(cls)] == names, cls.__name__


def test_records_are_frozen_and_compare_by_value():
    w = writer()
    first = w.HumanRecord(text="Read the form.")
    assert first == w.HumanRecord(text="Read the form.")
    with pytest.raises(dataclasses.FrozenInstanceError):
        first.text = "Changed."


def test_write_keeps_the_order_and_the_shape():
    w = writer()
    records = [
        w.HumanRecord(text="Check the logs."),
        w.ClientRecord(text="the model stopped with an error"),
        w.AgentRecord(mid="msg_01", blocks=({"type": "tool_use", "id": "t1", "name": "Read", "input": {}},)),
        w.ToolResultsRecord(results={"t1": ("log line", False)}),
    ]
    transcript = w.write("claude-code", "sess-1", None, records)

    assert transcript.dialect == "claude-code"
    assert transcript.session_id == "sess-1"
    assert transcript.leaf_id is None
    assert isinstance(transcript.records, tuple)
    assert list(transcript.records) == records


def test_write_takes_any_iterable_and_keeps_the_leaf_id():
    w = writer()
    transcript = w.write("pi", "sess-pi", "leaf-9", (r for r in [w.HumanRecord(text="Go.")]))
    assert transcript.dialect == "pi"
    assert transcript.leaf_id == "leaf-9"
    assert transcript.records == (w.HumanRecord(text="Go."),)


def test_write_takes_no_path_and_writes_in_memory():
    w = writer()
    assert list(inspect.signature(w.write).parameters) == ["dialect", "session_id", "leaf_id", "records"]
