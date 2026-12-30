"""Reads a session file into the priority transcript."""
from __future__ import annotations

from pathlib import Path

from priority.transcripts import from_claude_code, from_pi, priority_dev_transcript_writer
from priority.transcripts.host_transcript_dialect import host_transcript_dialect
from priority.transcripts.priority_dev_transcript_writer import Dialect, PriorityTranscript


def read_with_ids(path: Path) -> tuple[PriorityTranscript, tuple[str, ...]]:
    """Read a session file into a priority transcript, through its dialect adapter.
    Beside it is the session entry id of each record."""
    dialect = host_transcript_dialect(path)
    adapter = from_pi if dialect == "pi" else from_claude_code
    branch, ids = adapter.records_with_ids(path)
    transcript = priority_dev_transcript_writer.write(dialect, branch.session_id, branch.leaf_id, branch.items)
    return transcript, ids


def read_transcript(path: Path) -> PriorityTranscript:
    """Read a session file into a priority transcript."""
    return read_with_ids(path)[0]
