"""Slice 6, E2: the Pi and OMP adapter.

Contract, per `03-program-design.md` and `epic-E2-design.md` (slice 6):

- `from_pi.records(path)` returns a `Branch(session_id, leaf_id, items)`. `session_id` is the `id` of the
  `type: "session"` line. OMP writes a `title` line before it, and that line never gives the id.
- The leaf is the last entry of type `message`, `compaction`, or `branch_summary` in file order. The walk goes
  from the leaf along `parentId` to the root, over every entry type, and the path is reversed. An entry that is
  not on that path is not read.
- On the path: a `message` of role `user` is a human record (text blocks, or a string). Role `assistant` is an
  agent record: `mid` is the entry id, and the blocks are `text` and `tool_use`. The adapter converts a
  `toolCall` block (`id`, `name`, `arguments`) to a `tool_use` block with `input` set to `arguments`, and it
  drops `thinking` blocks. Role `toolResult` is a tool-results record: `toolCallId` to (text, `isError`).
  A `compaction` and a `branch_summary` are client records with the `summary` text.
- The adapter drops role `system` and role `custom` messages, every `custom` and `custom_message` entry, every
  `priority.*` entry, and every other entry type (`model_change`, `title`, `model_usage`, and the like).
- The adapter drops each `toolCall` named `priority_read`, and the `toolResult` whose `toolName` is
  `priority_read` or whose `toolCallId` is the id of a dropped call.
- `read_transcript(path)` picks this adapter for the `pi` dialect. `transcript.leaf_id` is the leaf.
"""
from __future__ import annotations

import json

import pytest

from pi_session_support import (OMP_FIXTURES, PI_FIXTURES, FIXTURES, assistant, branch_summary, call_block,
                                compaction, custom, everything, kinds, model_usage, pi_adapter, read_pi,
                                results_of, session_line, text_block, tool_result, user, write_session)
from brief_support import require

BRANCHED = PI_FIXTURES / "branched-session.jsonl"
OMP = OMP_FIXTURES / "session.jsonl"
OMP_ID = "0b1c2d3e-aaaa-7bbb-8ccc-000000000001"


def agent_blocks(items, mid: str) -> list[dict]:
    (found,) = [item for item in items if type(item).__name__ == "AgentRecord" and item.mid == mid]
    return list(found.blocks)


def texts_of(items, kind: str) -> list[str]:
    return [item.text for item in items if type(item).__name__ == kind]


# ---- 1. The branch shape -----------------------------------------------------

def test_a_pi_branch_names_the_header_id_and_the_leaf():
    branch = pi_adapter().records(BRANCHED)
    assert type(branch).__name__ == "Branch"
    assert getattr(branch, "_fields", None) == ("session_id", "leaf_id", "items")
    assert branch.session_id == "pi-branched-0001"
    assert branch.leaf_id == "e18"

    w = require("priority.transcripts.priority_dev_transcript_writer")
    assert len(branch.items) > 0
    for item in branch.items:
        assert isinstance(item, (w.HumanRecord, w.SummaryRecord, w.AgentRecord, w.ToolResultsRecord)), type(item)


# ---- 2. Only the active branch -------------------------------------------------

def test_only_the_active_branch_reaches_the_records():
    items = pi_adapter().records(BRANCHED).items
    assert kinds(items) == ["HumanRecord", "AgentRecord", "AgentRecord", "SummaryRecord", "HumanRecord",
                            "AgentRecord", "AgentRecord", "AgentRecord", "SummaryRecord", "AgentRecord"]
    assert [item.mid for item in items if type(item).__name__ == "AgentRecord"] == [
        "e03", "e08", "e12", "e14", "e16", "e18"]
    assert "ABANDONED" not in everything(items), "an entry of the abandoned branch was read"


def test_the_walk_follows_the_last_written_leaf_not_the_deepest_branch(tmp_path):
    path = write_session(
        tmp_path / "fork.jsonl", session_line("fork-1"),
        user("e1", None, "Start."),
        assistant("e2", "e1", text_block("Branch A, first reply.")),
        user("e3", "e2", "Branch A, deeper ask."),
        assistant("e4", "e3", text_block("Branch A, deepest reply.")),
        assistant("e5", "e1", text_block("Branch B, written last.")),
    )
    branch = pi_adapter().records(path)
    assert branch.leaf_id == "e5"
    assert kinds(branch.items) == ["HumanRecord", "AgentRecord"]
    assert [item.mid for item in branch.items if type(item).__name__ == "AgentRecord"] == ["e5"]


def test_the_leaf_is_the_last_message_entry_not_the_last_line(tmp_path):
    path = write_session(
        tmp_path / "trailing.jsonl", session_line("trail-1"),
        user("e1", None, "First ask."),
        assistant("e2", "e1", text_block("First reply.")),
        user("e3", "e2", "Second ask."),
        assistant("e4", "e3", text_block("Second reply.")),
        custom("e5", "e4", "turn-end", {"reason": "stop"}),
        model_usage("e6", "e2"),
    )
    branch = pi_adapter().records(path)
    assert branch.leaf_id == "e4"
    assert kinds(branch.items) == ["HumanRecord", "AgentRecord", "HumanRecord", "AgentRecord"]


@pytest.mark.parametrize("closer", ["compaction", "branch_summary"])
def test_a_compaction_or_branch_summary_can_be_the_leaf(tmp_path, closer):
    last = (compaction("e3", "e2", "SUMMARY-LEAF the session so far.", "e2") if closer == "compaction"
            else branch_summary("e3", "e2", "SUMMARY-LEAF the session so far.", "e1"))
    path = write_session(tmp_path / "closer.jsonl", session_line("closer-1"),
                         user("e1", None, "An ask."), assistant("e2", "e1", text_block("A reply.")), last)
    branch = pi_adapter().records(path)
    assert branch.leaf_id == "e3"
    assert kinds(branch.items) == ["HumanRecord", "AgentRecord", "SummaryRecord"]
    assert texts_of(branch.items, "SummaryRecord") == ["SUMMARY-LEAF the session so far."]


# ---- 3. Summary records ----------------------------------------------------------

def test_a_compaction_and_a_branch_summary_are_summary_records_with_the_summary_text():
    items = pi_adapter().records(BRANCHED).items
    assert texts_of(items, "SummaryRecord") == [
        "COMPACTED-SUMMARY the form got an email check.",
        "BRANCH-SUMMARY the engineer left a side branch.",
    ]


# ---- 4. Messages -------------------------------------------------------------------

def test_user_text_blocks_and_a_user_string_both_give_human_records():
    items = pi_adapter().records(BRANCHED).items
    assert [t.strip() for t in texts_of(items, "HumanRecord")] == [
        "Add email validation to the signup form.",  # a list of text blocks
        "Now add a phone check.",  # a plain string
    ]


def test_a_tool_call_block_becomes_a_tool_use_block_and_thinking_is_dropped():
    items = pi_adapter().records(BRANCHED).items
    blocks = agent_blocks(items, "e03")
    assert [b["type"] for b in blocks] == ["text", "tool_use"]
    assert blocks[0]["text"] == "I will read the form."
    assert blocks[1]["id"] == "call_read1"
    assert blocks[1]["name"] == "read"
    assert blocks[1]["input"] == {"path": "form.py"}
    for item in items:
        if type(item).__name__ == "AgentRecord":
            assert all(b["type"] in ("text", "tool_use") for b in item.blocks), item
    assert "THINKING-MARKER" not in everything(items)


def test_a_text_block_next_to_a_tool_call_stays():
    items = pi_adapter().records(BRANCHED).items
    blocks = agent_blocks(items, "e14")
    assert [b["type"] for b in blocks] == ["text", "tool_use"]
    assert blocks[1]["name"] == "bash"
    assert blocks[1]["input"] == {"command": "pytest -q"}


def test_a_tool_result_gives_its_text_and_its_error_flag():
    items = pi_adapter().records(BRANCHED).items
    results = results_of(items)
    assert set(results) == {"call_read1", "call_b1"}
    assert results["call_read1"] == ("def validate(): pass", False)
    text, is_error = results["call_b1"]  # two text blocks
    assert "5 passed" in text and "in 0.2s" in text
    assert is_error is False


def test_an_error_tool_result_keeps_its_flag_and_an_id_with_a_bar():
    items = pi_adapter().records(OMP).items
    assert results_of(items) == {"call_rd1|fc_1": ("Error: report.csv not found", True)}


# ---- 5. Dropped entries -----------------------------------------------------------

@pytest.mark.parametrize("marker", [
    "SYSTEM-ROLE-MARKER",  # a message of role system
    "CUSTOM-ROLE-MARKER",  # a message of role custom
    "PRIORITY-MARK-MARKER",  # a priority.* custom entry
])
def test_system_and_custom_messages_and_priority_entries_never_reach_the_records(marker):
    items = pi_adapter().records(BRANCHED).items
    assert marker not in everything(items)
    assert kinds(items).count("HumanRecord") == 2, "a dropped entry became a human record"


@pytest.mark.parametrize("marker", ["MEMORY-RECALL-MARKER", "ADVISOR-NOTE", "THINKING-MARKER", "ABANDONED-OMP"])
def test_omp_custom_entries_custom_messages_and_model_entries_never_reach_the_records(marker):
    items = pi_adapter().records(OMP).items
    assert marker not in everything(items)


def test_a_custom_entry_in_the_middle_of_the_chain_does_not_cut_the_walk():
    """e11 of the branched file is a priority.* entry between e10 and e11c; the records on both sides stay."""
    items = pi_adapter().records(BRANCHED).items
    assert texts_of(items, "HumanRecord")[-1].strip() == "Now add a phone check."
    assert "e12" in [item.mid for item in items if type(item).__name__ == "AgentRecord"]


# ---- 6. priority_read is dropped -------------------------------------------------

def test_the_priority_read_call_and_its_result_are_dropped():
    items = pi_adapter().records(BRANCHED).items
    for item in items:
        if type(item).__name__ == "AgentRecord":
            assert all(b.get("name") != "priority_read" for b in item.blocks), item
    assert "call_pr1" not in results_of(items), "the priority_read result stayed"
    assert "READING-MARKER" not in everything(items)
    assert "priority_read" not in everything(items)


def test_another_tool_call_stays_with_its_result():
    items = pi_adapter().records(BRANCHED).items
    names = [b["name"] for item in items if type(item).__name__ == "AgentRecord"
             for b in item.blocks if b["type"] == "tool_use"]
    assert names == ["read", "bash"]


def test_the_priority_read_call_of_an_omp_file_is_dropped_with_its_result():
    items = pi_adapter().records(OMP).items
    assert [b["type"] for b in agent_blocks(items, "m13")] == ["text"]
    assert "call_pr9|fc_9" not in results_of(items)
    assert "OMP-READING-MARKER" not in everything(items)


def test_a_result_named_priority_read_is_dropped_when_its_call_is_not_on_the_branch(tmp_path):
    path = write_session(
        tmp_path / "orphan.jsonl", session_line("orphan-1"),
        user("e1", None, "Check the logs."),
        assistant("e2", "e1", text_block("Reading."), call_block("call_ok", "bash", {"command": "ls"}),
                  stop="toolUse"),
        tool_result("e3", "e2", "call_gone", "priority_read", "ORPHAN-MARKER a reading."),
        tool_result("e4", "e3", "call_ok", "bash", "a.py"),
        assistant("e5", "e4", text_block("Done.")),
    )
    items = pi_adapter().records(path).items
    assert results_of(items) == {"call_ok": ("a.py", False)}
    assert "ORPHAN-MARKER" not in everything(items)


def test_a_result_with_the_id_of_a_dropped_call_is_dropped_whatever_its_tool_name(tmp_path):
    path = write_session(
        tmp_path / "byid.jsonl", session_line("byid-1"),
        user("e1", None, "Check the logs."),
        assistant("e2", "e1", text_block("Reading."), call_block("call_pr", "priority_read", {}),
                  call_block("call_ok", "bash", {"command": "ls"}), stop="toolUse"),
        tool_result("e3", "e2", "call_pr", "wrapper", "BYID-MARKER a reading."),
        tool_result("e4", "e3", "call_ok", "bash", "a.py"),
        assistant("e5", "e4", text_block("Done.")),
    )
    items = pi_adapter().records(path).items
    assert results_of(items) == {"call_ok": ("a.py", False)}
    assert [b["name"] for b in agent_blocks(items, "e2") if b["type"] == "tool_use"] == ["bash"]
    assert "BYID-MARKER" not in everything(items)


# ---- 7. read_transcript picks the adapter ----------------------------------------

def test_read_transcript_reads_a_pi_file_through_the_pi_adapter():
    transcript = read_pi(BRANCHED)
    branch = pi_adapter().records(BRANCHED)
    assert transcript.dialect == "pi"
    assert transcript.session_id == "pi-branched-0001"
    assert transcript.leaf_id == "e18"
    assert transcript.records == tuple(branch.items)


def test_read_transcript_reads_an_omp_file_and_names_the_session_line_not_the_title_line():
    transcript = read_pi(OMP)
    assert transcript.dialect == "pi"
    assert transcript.session_id == OMP_ID
    assert transcript.leaf_id == "m16"
    hosts = require("priority.transcripts.host_transcript_dialect")
    assert hosts.host_name(OMP, "pi") == "omp"
    assert hosts.host_name(BRANCHED, "pi") == "pi"
    assert kinds(transcript.records) == ["HumanRecord", "AgentRecord", "AgentRecord", "SummaryRecord",
                                         "HumanRecord", "AgentRecord", "AgentRecord"]
    assert texts_of(transcript.records, "SummaryRecord") == [
        "OMP-COMPACTION the report was read and the totals match."]


# ---- 8. A redacted copy of a real session of each host ---------------------------

REAL = {
    "pi": {"path": PI_FIXTURES / "redacted-real-session.jsonl", "session_id": "01a225e7-a0fb-76a7-9cc0-fec8554c8756",
           "leaf_id": "142237f9", "agents": ["4d8a1e6c", "b2b9a7b8", "6e9bcf6e", "142237f9"],
           "result": ("call_0wlfnenz", "made-up text 62")},
    "omp": {"path": OMP_FIXTURES / "redacted-real-session.jsonl", "session_id": "01a225f5-7f75-7083-b9bd-c2a803718151",
            "leaf_id": "80504a6c", "agents": ["9d456261", "de7939ac", "c5839696", "80504a6c"],
            "result": ("call_rhsnfcfh|fc_725336_0", "made-up text 27")},
}


def assert_redacted_copy(path) -> None:
    text = path.read_text()
    assert len(text.splitlines()) <= 40, f"{path.name} is longer than 40 lines"
    assert "/Users/" not in text and "theb" not in text, f"{path.name} holds a real path"
    redact = require("priority.brief.redact")
    assert redact.redact_with_count(text)[1] == 0, f"{path.name} holds a secret"


@pytest.mark.parametrize("host", REAL)
def test_a_redacted_real_session_reads_as_one_active_branch(host):
    real = REAL[host]
    assert_redacted_copy(real["path"])
    first = json.loads(real["path"].read_text().splitlines()[0])
    assert (first["type"] == "title") == (host == "omp"), "the first line must match the host"

    transcript = read_pi(real["path"])
    assert transcript.dialect == "pi"
    assert transcript.session_id == real["session_id"]
    assert transcript.leaf_id == real["leaf_id"]
    assert kinds(transcript.records) == ["HumanRecord", "AgentRecord", "HumanRecord", "AgentRecord",
                                         "HumanRecord", "AgentRecord", "AgentRecord"]
    assert [item.mid for item in transcript.records if type(item).__name__ == "AgentRecord"] == real["agents"]
    call_id, result_text = real["result"]
    assert results_of(transcript.records) == {call_id: (result_text, False)}
    assert "thinking" not in everything(transcript.records)
