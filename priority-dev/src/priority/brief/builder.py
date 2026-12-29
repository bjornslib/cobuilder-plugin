"""Builds a StopBrief from a priority transcript."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Sequence

from priority.brief.stop_brief import (
    BUDGET_CHARS,
    Abstain,
    Ask,
    BriefText,
    HumanItem,
    OpenQuestion,
    RunItem,
    StopBrief,
    TextItem,
    ToolItem,
)
from priority.brief.redact import redact_with_count
from priority.brief.fit_budget import shrink_brief
from priority.brief.find_stop import collect_after_stop, find_ask, find_stops
from priority.transcripts.priority_dev_transcript_writer import (
    AgentRecord,
    HumanRecord,
    PriorityTranscript,
    ToolResultsRecord,
    TranscriptRecord,
)


def _tool_results(records: Sequence[TranscriptRecord]) -> dict[str, tuple[str, bool]]:
    """Merge the tool results of every record in order, so a later result wins."""
    merged: dict[str, tuple[str, bool]] = {}
    for record in records:
        if isinstance(record, ToolResultsRecord):
            merged.update(record.results)
    return merged


def _build_items_and_final(
    records: Sequence[TranscriptRecord],
    ask_idx: int | None,
    target_idx: int,
    tool_results: dict[str, tuple[str, bool]],
) -> tuple[tuple[RunItem, ...], str, int]:
    items: list[RunItem] = []
    redactions = 0
    run_start = ask_idx + 1 if ask_idx is not None else 0
    final_text_blocks: list[str] = []
    target_mid = records[target_idx].mid

    def clean(text: str) -> str:
        nonlocal redactions
        result, count = redact_with_count(text)
        redactions += count
        return result

    for j in range(run_start, target_idx + 1):
        record = records[j]
        if isinstance(record, HumanRecord):
            items.append(HumanItem(text=clean(record.text)))
        elif isinstance(record, AgentRecord):
            is_target = j == target_idx or record.mid == target_mid
            for block in record.blocks:
                block_type = block.get("type")
                if block_type == "text":
                    if is_target:
                        final_text_blocks.append(block.get("text", ""))
                    else:
                        items.append(TextItem(text=clean(block.get("text", ""))))
                elif block_type == "tool_use":
                    tool_id = block.get("id", "")
                    raw_result, is_error = tool_results.get(tool_id, ("", False))
                    tool_input = json.dumps(block.get("input", {}))
                    items.append(ToolItem(
                        tool=block.get("name", ""),
                        input=BriefText(clean(tool_input)),
                        result=clean(raw_result),
                        is_error=is_error,
                    ))

    final_text = clean("\n\n".join(final_text_blocks))
    return tuple(items), final_text, redactions


def _check_budget(brief: StopBrief) -> Abstain | None:
    model_text = brief.for_model()
    if len(model_text) <= BUDGET_CHARS:
        return None

    tool_items = [it for it in brief.items if it.type == "tool"]
    protected_size = len(brief._render(exclude_older_payloads=True))
    if protected_size > BUDGET_CHARS:
        return Abstain(
            reason="brief_too_large",
            detail=f"the parts that never shrink alone exceed the budget ({protected_size} > {BUDGET_CHARS})",
            final=True,
        )

    older_tools = tool_items[:-3] if len(tool_items) > 3 else []
    entries = []
    for it in older_tools:
        entries.append((len(it.result), f"{it.tool} result ({len(it.result)} chars): {it.result[:60]}"))
        entries.append((len(it.input), f"{it.tool} input ({len(it.input)} chars): {it.input[:60]}"))
    entries.sort(key=lambda x: x[0], reverse=True)

    detail_lines = [f"protected parts: {protected_size} chars. Older exchanges:"]
    for _, desc in entries:
        detail_lines.append(f"  {desc}")

    return Abstain(
        reason="brief_too_large",
        detail="\n".join(detail_lines),
        final=False,
    )


def _open_questions(raw: list[dict[str, Any]] | None) -> tuple[tuple[OpenQuestion, ...], int]:
    """The open questions with their text redacted, and the number of redactions."""
    redactions = 0

    def clean(text: str) -> str:
        nonlocal redactions
        result, count = redact_with_count(text)
        redactions += count
        return result

    questions = tuple(
        OpenQuestion(question=clean(item["question"]),
                     labels=tuple(clean(option["label"]) for option in item["options"]))
        for item in raw or ()
    )
    return questions, redactions


def build_brief(transcript: PriorityTranscript, stop: int | None = None, previous: Any = None, *,
                shrink_lm: Any = None, log_dir: Path | str | None = None,
                digest_label: str = "PREVIOUS RUN",
                open_questions: list[dict[str, Any]] | None = None) -> StopBrief | Abstain:
    """Build a StopBrief from a priority transcript and optional 1-based stop index, within the budget.

    `previous` is the RunDigest of the run before. With `shrink_lm`, an over-budget brief shrinks its largest
    older inputs and results, one call at a time, until it fits. `open_questions` is a list in the
    AskUserQuestion input shape, checked by the caller. With it, the stop is a question stop.
    """
    brief = assemble_brief(transcript, stop, previous, digest_label=digest_label, open_questions=open_questions)
    if isinstance(brief, Abstain):
        return brief
    abstain = _check_budget(brief)
    if abstain is None:
        return brief
    if shrink_lm is None or abstain.final:
        return abstain
    return shrink_brief(brief, shrink_lm, log_dir)


def assemble_brief(transcript: PriorityTranscript, stop: int | None = None, previous: Any = None, *,
                   digest_label: str = "PREVIOUS RUN",
                   open_questions: list[dict[str, Any]] | None = None) -> StopBrief | Abstain:
    """The StopBrief of a stop at whatever size it has. The only Abstain is for a stop that is not there."""
    records = transcript.records
    tool_results = _tool_results(records)
    stop_indices = find_stops(records)

    if not stop_indices:
        return Abstain(reason="no_agent_reply")

    if stop is None:
        stop = len(stop_indices)
    elif stop < 1 or stop > len(stop_indices):
        return Abstain(reason="no_agent_reply")
    target_idx = stop_indices[stop - 1]

    is_last = target_idx == stop_indices[-1]

    after_stop, after_redactions = collect_after_stop(records, target_idx, is_last)
    client_messages = tuple(line.text for line in after_stop if line.source == "client")
    stop_source = "client_error" if client_messages else "agent"

    ask_idx, ask_text, ask_redactions = find_ask(records, target_idx)
    items, final_str, item_redactions = _build_items_and_final(records, ask_idx, target_idx, tool_results)
    questions, question_redactions = _open_questions(open_questions)

    return StopBrief(
        ask=Ask(text=ask_text),
        items=items,
        final=final_str,
        stop_source=stop_source,
        client_messages=client_messages,
        after_stop=tuple(after_stop),
        redactions=after_redactions + ask_redactions + item_redactions + question_redactions,
        previous=previous,
        digest_label=digest_label,
        session_id=transcript.session_id,
        stop=f"{stop:03d}",
        open_questions=questions,
    )
