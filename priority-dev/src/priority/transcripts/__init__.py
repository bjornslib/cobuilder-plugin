"""Reads a session file into the priority transcript."""
from __future__ import annotations

from pathlib import Path

from priority.transcripts import from_claude_code, priority_dev_transcript_writer
from priority.transcripts.host_transcript_dialect import SessionFileError, host_transcript_dialect
from priority.transcripts.priority_dev_transcript_writer import Dialect, PriorityTranscript


def _branch(path: Path, dialect: Dialect):
    """Read the active branch of a session file of the named dialect."""
    if dialect == "claude-code":
        return from_claude_code.records(path)
    raise SessionFileError(f"no adapter for the {dialect} dialect yet")


def read_transcript(path: Path) -> PriorityTranscript:
    """Read a session file into a priority transcript, through its dialect adapter."""
    dialect = host_transcript_dialect(path)
    branch = _branch(path, dialect)
    return priority_dev_transcript_writer.write(dialect, branch.session_id, branch.leaf_id, branch.items)
