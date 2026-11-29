"""Slice 5, E2: the Claude Code adapter.

Contract, per `03-program-design.md` and `epic-E2-design.md`:

- `records(path)` returns a `Branch(session_id, leaf_id, items)`. For a Claude Code file,
  `session_id` is the file stem and `leaf_id` is None.
- `items` holds the priority records that `priority_dev_transcript_writer` takes: a human,
  client, or agent record for each record that `classify_records` gives today, in the same
  order, and one tool-results record for each user record that holds a tool result.
- A user record that holds text and tool results gives its tool-results record before its
  human record.
- A Bash tool use whose command starts with `priority read` or `uv run priority read`
  (after stripping) is dropped, and so is the tool result of its id.
- `priority.brief.transcript` is deleted; this module takes its place.
"""
from __future__ import annotations

import importlib.util

from brief_support import FIXTURES, Transcript, require, result_block, text_block, tool_use_block


def adapter():
    return require("priority.transcripts.from_claude_code")


def writer():
    return require("priority.transcripts.priority_dev_transcript_writer")


def kinds(items) -> list[str]:
    return [type(item).__name__ for item in items]


def results_of(items) -> dict[str, tuple[str, bool]]:
    merged: dict[str, tuple[str, bool]] = {}
    for item in items:
        if type(item).__name__ == "ToolResultsRecord":
            merged.update(item.results)
    return merged


# ---- 1. The branch shape ----------------------------------------------------

def test_claude_code_branch_names_the_file_stem_and_the_priority_records():
    branch = adapter().records(FIXTURES / "brief-plain.jsonl")
    assert type(branch).__name__ == "Branch"
    assert getattr(branch, "_fields", None) == ("session_id", "leaf_id", "items")
    assert branch.session_id == "brief-plain"
    assert branch.leaf_id is None

    w = writer()
    assert len(branch.items) > 0
    for item in branch.items:
        assert isinstance(item, (w.HumanRecord, w.ClientRecord, w.AgentRecord, w.ToolResultsRecord)), type(item)


def test_the_records_keep_the_order_of_the_session():
    branch = adapter().records(FIXTURES / "brief-plain.jsonl")
    assert kinds(branch.items) == ["HumanRecord", "AgentRecord", "ToolResultsRecord",
                                   "AgentRecord", "ToolResultsRecord", "AgentRecord"]


def test_a_synthetic_assistant_record_is_a_client_record(tmp_path):
    t = Transcript()
    t.human("Read the form.")
    t.reply("Done.")
    t.synthetic("the model returned an error")
    branch = adapter().records(t.write(tmp_path / "client.jsonl"))
    assert kinds(branch.items)[-1] == "ClientRecord"
    assert branch.items[-1].text == "the model returned an error"


# ---- 2. Tool results, including a mixed user record -------------------------

def test_a_user_record_with_only_tool_results_gives_a_tool_results_record(tmp_path):
    t = Transcript()
    t.human("Read the log.")
    t.exchange("Read", {"file_path": "a.py"}, "file contents")
    t.reply("Done.")
    branch = adapter().records(t.write(tmp_path / "tools.jsonl"))
    assert kinds(branch.items) == ["HumanRecord", "AgentRecord", "ToolResultsRecord", "AgentRecord"]
    assert results_of(branch.items) == {"toolu_0001": ("file contents", False)}


def test_a_mixed_user_record_gives_its_tool_results_before_its_human_line(tmp_path):
    t = Transcript()
    t.human("Check the logs.")
    t.assistant(text_block("Reading the log."),
                tool_use_block("toolu_drop", "Bash", {"command": "priority read session.jsonl"}))
    t.human([text_block("keep going"),
             result_block("toolu_drop", "MARKER-DROPPED"),
             result_block("toolu_keep", "kept line")])
    t.reply("Done.")
    branch = adapter().records(t.write(tmp_path / "mixed.jsonl"))

    assert kinds(branch.items) == ["HumanRecord", "AgentRecord", "ToolResultsRecord", "HumanRecord", "AgentRecord"]
    assert branch.items[2].results == {"toolu_keep": ("kept line", False)}
    assert branch.items[3].text.strip() == "keep going"


# ---- 3. A priority read call is dropped -------------------------------------

def test_priority_read_calls_and_their_results_are_dropped():
    branch = adapter().records(FIXTURES / "brief-priority-read.jsonl")

    for item in branch.items:
        if type(item).__name__ != "AgentRecord":
            continue
        for block in item.blocks:
            command = (block.get("input") or {}).get("command", "") if block.get("type") == "tool_use" else ""
            stripped = command.strip()
            assert not stripped.startswith("priority read"), block
            assert not stripped.startswith("uv run priority read"), block

    results = results_of(branch.items)
    assert "toolu_01" not in results, "the uv run priority read result stayed"
    assert "toolu_02" not in results, "the priority read result stayed"
    assert results["toolu_03"] == ("5 passed in 0.21s", False), "another Bash call must stay"


def test_another_bash_command_stays(tmp_path):
    t = Transcript()
    t.human("Run the tests.")
    t.exchange("Bash", {"command": "pytest tests -q"}, "12 passed")
    t.reply("Green.")
    branch = adapter().records(t.write(tmp_path / "bash.jsonl"))
    assert results_of(branch.items) == {"toolu_0001": ("12 passed", False)}
    tools = [block for item in branch.items
             if type(item).__name__ == "AgentRecord"
             for block in item.blocks if block.get("type") == "tool_use"]
    assert [block["name"] for block in tools] == ["Bash"]


# ---- 4. The old module is gone ---------------------------------------------

def test_brief_transcript_module_is_deleted():
    assert importlib.util.find_spec("priority.brief.transcript") is None, \
        "priority.brief.transcript still exists; the read code moved to transcripts/from_claude_code.py"
