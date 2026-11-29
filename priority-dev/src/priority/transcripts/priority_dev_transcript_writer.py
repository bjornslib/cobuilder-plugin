"""The priority transcript: the one shape between a host session and the brief."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable, Literal

Dialect = Literal["claude-code", "pi"]


@dataclass(frozen=True)
class HumanRecord:
    text: str


@dataclass(frozen=True)
class ClientRecord:
    text: str


@dataclass(frozen=True)
class SummaryRecord:
    """A Pi or OMP `compaction` or `branch_summary`: host text that ends a stretch, never a client error."""
    text: str


@dataclass(frozen=True)
class AgentRecord:
    mid: str
    blocks: tuple[dict, ...]


@dataclass(frozen=True)
class ToolResultsRecord:
    results: dict[str, tuple[str, bool]]


TranscriptRecord = HumanRecord | ClientRecord | SummaryRecord | AgentRecord | ToolResultsRecord


@dataclass(frozen=True)
class PriorityTranscript:
    dialect: Dialect
    session_id: str
    leaf_id: str | None
    records: tuple[TranscriptRecord, ...]


def write(dialect: Dialect, session_id: str, leaf_id: str | None,
          records: Iterable[TranscriptRecord]) -> PriorityTranscript:
    """Build a priority transcript in memory, with the records in the order given."""
    return PriorityTranscript(dialect=dialect, session_id=session_id, leaf_id=leaf_id,
                              records=tuple(records))
