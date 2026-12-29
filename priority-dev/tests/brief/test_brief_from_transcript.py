"""Slice 5, E2: the brief builder reads only a priority transcript.

Contract, per `03-program-design.md` and `epic-E2-design.md`:

- `transcripts.read_transcript(path)` gives a `PriorityTranscript`: the dialect, the session
  id, the leaf id, and the records in order.
- `build_brief(transcript, stop=None, previous=None, ...)` takes that transcript and no path.
  The brief takes its `session_id` from the transcript.
- The stop functions move to `brief/find_stop.py` and work on the priority records:
  `find_stops`, `find_ask`, `collect_after_stop`, and `is_bare_continue`.
- A Bash call of `priority read` and its result do not reach the brief.
"""
from __future__ import annotations

import pytest

from brief_support import FIXTURES, brief_api, require


def read_transcript(path):
    return require("priority.transcripts").read_transcript(path)


def adapter():
    return require("priority.transcripts.from_claude_code")


def writer():
    return require("priority.transcripts.priority_dev_transcript_writer")


# ---- 1. read_transcript ----------------------------------------------------

def test_read_transcript_names_the_dialect_the_session_and_the_records():
    transcript = read_transcript(FIXTURES / "brief-plain.jsonl")
    assert type(transcript).__name__ == "PriorityTranscript"
    assert transcript.dialect == "claude-code"
    assert transcript.session_id == "brief-plain"
    assert transcript.leaf_id is None
    assert isinstance(transcript.records, tuple)
    assert len(transcript.records) == 6


# ---- 2. The builder takes the transcript -----------------------------------

def test_the_builder_builds_a_brief_from_a_priority_transcript():
    brief = brief_api().build_brief(read_transcript(FIXTURES / "brief-plain.jsonl"))
    assert type(brief).__name__ == "StopBrief"
    assert brief.ask.text == "Add input validation to the signup form."
    assert brief.final.startswith("I added the check to the signup form.")


def test_the_builder_reads_no_path():
    with pytest.raises((AttributeError, TypeError, KeyError)):
        brief_api().build_brief(FIXTURES / "brief-plain.jsonl")


def test_the_brief_takes_its_session_id_from_the_transcript():
    branch = adapter().records(FIXTURES / "brief-plain.jsonl")
    transcript = writer().write("claude-code", "session-from-transcript", branch.leaf_id, branch.items)
    brief = brief_api().build_brief(transcript)
    assert brief.session_id == "session-from-transcript"


# ---- 3. The dropped priority read call -------------------------------------

def test_a_priority_read_call_and_its_result_stay_out_of_the_brief():
    text = brief_api().build_brief(read_transcript(FIXTURES / "brief-priority-read.jsonl")).for_model()
    assert "PRIORITY-READ-OUTPUT" not in text
    assert "priority read" not in text
    assert "pytest tests/test_signup.py -q" in text, "another Bash call must stay in the brief"
    assert "5 passed in 0.21s" in text, "another tool result must stay in the brief"


# ---- 4. The stop functions on priority records -----------------------------

def test_find_stops_and_find_ask_work_on_the_priority_records():
    find_stop = require("priority.brief.find_stop")
    w = writer()
    records = (
        w.HumanRecord(text="Check the logs."),
        w.AgentRecord(mid="m1", blocks=({"type": "tool_use", "id": "t1", "name": "Read", "input": {}},)),
        w.ToolResultsRecord(results={"t1": ("log line", False)}),
        w.AgentRecord(mid="m2", blocks=({"type": "text", "text": "Done."},)),
    )
    assert find_stop.find_stops(records) == [3]
    assert find_stop.find_ask(records, 3) == (0, "Check the logs.", 0)


def test_collect_after_stop_reads_a_client_record():
    find_stop = require("priority.brief.find_stop")
    w = writer()
    records = (
        w.HumanRecord(text="Check the logs."),
        w.AgentRecord(mid="m1", blocks=({"type": "text", "text": "Done."},)),
        w.ClientRecord(text="the model stopped with an error"),
    )
    after, redactions = find_stop.collect_after_stop(records, 1, True)
    assert [(line.source, line.text) for line in after] == [("client", "the model stopped with an error")]
    assert redactions == 0


def test_a_bare_continue_is_recognised_on_a_priority_record():
    find_stop = require("priority.brief.find_stop")
    assert find_stop.is_bare_continue("Continue.") is True
    assert find_stop.is_bare_continue("  continue  ") is True
    assert find_stop.is_bare_continue("keep going") is False


# The line that the durable host writes above each steer (`roleLine` in `hosts/durable/steer_delivery/steer_sent_once.ts`).
ROLE_LINES = [
    "From your orchestrator, in your lead thread b3bda3c1-72d2-4a65-bd46-ffffce099603 (steer 42):\n",
    "From your orchestrator, in your lead thread (steer 42):\n",
]


@pytest.mark.parametrize("role_line", ROLE_LINES)
def test_a_bare_continue_under_the_host_role_line_keeps_the_task_as_the_ask(role_line):
    find_stop = require("priority.brief.find_stop")
    w = writer()
    records = (
        w.HumanRecord(text="Check the logs."),
        w.AgentRecord(mid="m1", blocks=({"type": "text", "text": "One log is read."},)),
        w.HumanRecord(text=f"{role_line}Continue."),
        w.AgentRecord(mid="m2", blocks=({"type": "text", "text": "Done."},)),
    )
    assert find_stop.find_ask(records, 3) == (0, "Check the logs.", 0)


@pytest.mark.parametrize("role_line", ROLE_LINES)
def test_an_instruction_under_the_host_role_line_is_the_ask(role_line):
    find_stop = require("priority.brief.find_stop")
    w = writer()
    records = (
        w.HumanRecord(text="Check the logs."),
        w.AgentRecord(mid="m1", blocks=({"type": "text", "text": "One log is read."},)),
        w.HumanRecord(text=f"{role_line}Continue with the second log only."),
        w.AgentRecord(mid="m2", blocks=({"type": "text", "text": "Done."},)),
    )
    assert find_stop.find_ask(records, 3)[0] == 2
