"""Slice 5, E2: the host dialect named from the session header.

Contract, per `03-program-design.md` and `epic-E2-design.md`:

- `host_transcript_dialect(path)` skips leading lines of `type: "title"`. The first other line
  decides: `type == "session"` is `"pi"`, and anything else is `"claude-code"`.
- An empty file, a file with no JSON line, or a file with a `title` line and no record after it
  raises `SessionFileError`, a `ValueError`.
- `host_name(path, dialect)` names the host: `"claude-code"`, `"pi"`, or `"omp"`.
"""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from brief_support import require


def dialect_api():
    return require("priority.transcripts.host_transcript_dialect")


def write_lines(path: Path, *lines: dict) -> Path:
    path.write_text("".join(json.dumps(line) + "\n" for line in lines))
    return path


def claude_lines() -> list[dict]:
    return [
        {"type": "user", "uuid": "u1", "message": {"role": "user", "content": "Read the signup form."}},
        {"type": "assistant", "uuid": "a1",
         "message": {"id": "m1", "role": "assistant", "model": "claude-test-1",
                     "content": [{"type": "text", "text": "Done."}]}},
    ]


def session_line() -> dict:
    return {"type": "session", "id": "sess-1", "cwd": "/repo", "version": 3}


def pi_message_line() -> dict:
    return {"type": "message", "id": "m1", "parentId": None, "role": "user",
            "content": [{"type": "text", "text": "Read the form."}]}


# ---- 1. The header decides the dialect --------------------------------------

def test_claude_code_jsonl_is_claude_code(tmp_path):
    path = write_lines(tmp_path / "session.jsonl", *claude_lines())
    assert dialect_api().host_transcript_dialect(path) == "claude-code"


def test_a_summary_line_first_is_claude_code(tmp_path):
    """Claude Code files may start with an entry that has a type other than session."""
    path = write_lines(tmp_path / "session.jsonl", {"type": "summary", "summary": "A long session"}, *claude_lines())
    assert dialect_api().host_transcript_dialect(path) == "claude-code"


def test_a_session_line_first_is_pi(tmp_path):
    path = write_lines(tmp_path / "session.jsonl", session_line(), pi_message_line())
    assert dialect_api().host_transcript_dialect(path) == "pi"


def test_a_title_line_then_a_session_line_is_pi(tmp_path):
    """An OMP file leads with a title line; the session line is second."""
    path = write_lines(tmp_path / "session.jsonl", {"type": "title", "title": "Fix the form"},
                       session_line(), pi_message_line())
    assert dialect_api().host_transcript_dialect(path) == "pi"


def test_blank_lines_before_the_header_are_skipped(tmp_path):
    path = tmp_path / "session.jsonl"
    path.write_text("\n\n" + json.dumps(session_line()) + "\n")
    assert dialect_api().host_transcript_dialect(path) == "pi"


# ---- 2. A file that names no dialect raises ---------------------------------

def test_an_empty_file_raises(tmp_path):
    path = tmp_path / "empty.jsonl"
    path.write_text("")
    with pytest.raises(dialect_api().SessionFileError):
        dialect_api().host_transcript_dialect(path)


def test_a_blank_file_raises(tmp_path):
    path = tmp_path / "blank.jsonl"
    path.write_text("\n \n\t\n")
    with pytest.raises(dialect_api().SessionFileError):
        dialect_api().host_transcript_dialect(path)


def test_a_file_with_no_json_line_raises(tmp_path):
    path = tmp_path / "broken.jsonl"
    path.write_text("this is not JSON\nnor is this\n")
    with pytest.raises(dialect_api().SessionFileError):
        dialect_api().host_transcript_dialect(path)


def test_a_title_line_with_no_record_after_it_raises(tmp_path):
    path = write_lines(tmp_path / "title-only.jsonl", {"type": "title", "title": "Fix the form"})
    with pytest.raises(dialect_api().SessionFileError):
        dialect_api().host_transcript_dialect(path)


def test_session_file_error_is_a_value_error():
    api = dialect_api()
    assert issubclass(api.SessionFileError, ValueError)


# ---- 3. The host name -------------------------------------------------------

def test_host_name_of_a_claude_code_file(tmp_path):
    path = write_lines(tmp_path / "session.jsonl", *claude_lines())
    api = dialect_api()
    assert api.host_name(path, api.host_transcript_dialect(path)) == "claude-code"
