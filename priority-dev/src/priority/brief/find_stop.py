"""Finds the stops, the ask, and the lines after a stop in a priority transcript."""
from __future__ import annotations

import re
from typing import Sequence

from priority.brief.redact import redact_with_count
from priority.brief.stop_brief import AfterLine
from priority.transcripts.priority_dev_transcript_writer import (
    AgentRecord,
    ClientRecord,
    HumanRecord,
    SummaryRecord,
    ToolResultsRecord,
    TranscriptRecord,
)


# The line that the durable host writes above each steer (`roleLine` in `hosts/durable/steer_delivery/steer_sent_once.ts`).
ROLE_LINE = re.compile(r"\AFrom your orchestrator, in your lead thread[^\n]*\(steer [^()\s]+\):\n")


def classify(record: TranscriptRecord) -> str:
    """The kind of one priority record: `human`, `client`, `summary`, `agent`, or `tool_results`."""
    if isinstance(record, HumanRecord):
        return "human"
    if isinstance(record, ClientRecord):
        return "client"
    if isinstance(record, SummaryRecord):
        return "summary"
    if isinstance(record, AgentRecord):
        return "agent"
    if isinstance(record, ToolResultsRecord):
        return "tool_results"
    raise TypeError(f"not a priority record: {record!r}")


def is_bare_continue(text: str) -> bool:
    """True if text is 'continue' ignoring case, trailing punctuation, and the host's role line."""
    return ROLE_LINE.sub("", text).strip().rstrip(".!?:;, \t\n\r").lower() == "continue"


def find_stops(records: Sequence[TranscriptRecord]) -> list[int]:
    """Find the indices of the last agent record in each stretch."""
    boundaries = [-1]
    for idx, record in enumerate(records):
        if classify(record) in ("human", "client", "summary"):
            boundaries.append(idx)
    boundaries.append(len(records))

    stop_indices: list[int] = []
    for i in range(len(boundaries) - 1):
        start = boundaries[i] + 1
        end = boundaries[i + 1]
        agent_idxs = [j for j in range(start, end) if classify(records[j]) == "agent"]
        if agent_idxs:
            stop_indices.append(agent_idxs[-1])
    return stop_indices


def collect_after_stop(
    records: Sequence[TranscriptRecord], target_idx: int, is_last_stop: bool
) -> tuple[list[AfterLine], int]:
    """Collect client and trailing human lines, with their redaction count."""
    after: list[AfterLine] = []
    redactions = 0
    if is_last_stop:
        relevant = list(records[target_idx + 1:])
    else:
        relevant = []
        for record in records[target_idx + 1:]:
            if classify(record) in ("human", "agent"):
                break
            relevant.append(record)
    for record in relevant:
        kind = classify(record)
        if kind not in ("client", "summary", "human"):
            continue
        text, count = redact_with_count(record.text)
        after.append(AfterLine(source=kind, text=text))
        redactions += count
    return after, redactions


def find_ask(records: Sequence[TranscriptRecord], target_idx: int) -> tuple[int | None, str, int]:
    """Find and redact the last human ask before the stop."""
    ask_idx = None
    for j in range(target_idx - 1, -1, -1):
        record = records[j]
        if classify(record) == "human" and not is_bare_continue(record.text):
            ask_idx = j
            break
    if ask_idx is None:
        for j in range(target_idx - 1, -1, -1):
            if classify(records[j]) == "human":
                ask_idx = j
                break
    text, count = redact_with_count(records[ask_idx].text) if ask_idx is not None else ("", 0)
    return ask_idx, text, count
