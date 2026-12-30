"""A run over the budget of one brief: the request, the rolling digest, the last three tool exchanges, the final reply."""
from __future__ import annotations

from dataclasses import replace
from pathlib import Path
from typing import Any

from priority.brief.find_stop import find_stops
from priority.brief.stop_brief import AfterLine, Ask, BriefText, StopBrief, digest_lines
from priority.interpreter import Abstain, RunDigest
from priority.interpreter.call_log import CallRecorder
from priority.reading.rolling_digest import empty_state, fold_transcript, fold_units
from priority.transcripts.priority_dev_transcript_writer import PriorityTranscript

LONG_TEXT = 30_000  # a request or a final reply over this size is summed up
CLOSING_TEXT = 10_000  # so are the client messages together, and the lines after the stop together
INPUT_CAP, RESULT_CAP = 5_000, 20_000  # of one of the last three tool exchanges


def _cut(text: str, cap: int) -> str:
    """The head and the tail of a text over `cap` characters."""
    if len(text) <= cap:
        return text
    return f"{text[:cap // 2]}\n[... cut ...]\n{text[-cap // 2:]}"


def run_digest(session: tuple[PriorityTranscript, tuple[str, ...]], stop: int | None, lm: Any, log_dir: Path | None
               ) -> tuple[RunDigest | None, Abstain | None, tuple[str, ...]]:
    """The rolling digest up to the stop, the Abstain when no part of the run could be folded, and the gaps."""
    transcript, ids = session
    stops = find_stops(transcript.records)
    earlier = stop is not None and 0 < stop < len(stops)  # an earlier stop sees no later record, and keeps no state
    if earlier:
        end = stops[stop - 1] + 1
        transcript, ids = replace(transcript, records=transcript.records[:end]), ids[:end]
    state = fold_transcript(transcript, ids, log_dir, lm, keep_state=not earlier)
    if state.gaps and not state.digest.ran:
        failed = Abstain(reason="model_error", detail=f"every part of the run failed: {', '.join(state.gaps)}")
        return None, failed, state.gaps
    return state.digest, None, state.gaps


def _summed(name: str, text: str, lm: Any, recorder: CallRecorder, cap: int = LONG_TEXT) -> str:
    """The text, or for one too long on its own, its digest."""
    if len(text) <= cap:
        return text
    state = empty_state()
    for _, state in fold_units([(name, text)], state, lm, recorder):
        pass
    lines = ["[too long, so summed up]", *digest_lines(state.digest)]
    if state.gaps:
        lines.append(f"[{len(state.gaps)} parts of this text could not be summed up]")
    return _cut("\n".join(lines), cap)


def _closing(name: str, lines: tuple[AfterLine, ...], lm: Any, recorder: CallRecorder) -> tuple[AfterLine, ...]:
    """The lines, or for lines too long together, one line with their digest."""
    text = "\n".join(f"[{line.source}] {line.text}" for line in lines)
    if len(text) <= CLOSING_TEXT:
        return lines
    return (AfterLine(source="summary", text=_summed(name, text, lm, recorder, CLOSING_TEXT)),)


def compact_brief(brief: StopBrief, gaps: tuple[str, ...], lm: Any, log_dir: Path | None) -> StopBrief:
    """The brief of a longer run. Its digest is `brief.previous`."""
    recorder = CallRecorder(log_dir, session_id=brief.session_id, stop=brief.stop)
    tools = [item for item in brief.items if item.type == "tool"][-3:]
    client = _closing("client messages", tuple(AfterLine("client", text) for text in brief.client_messages), lm, recorder)
    after = tuple(line for line in brief.after_stop if line.source in ("summary", "human"))
    return replace(
        brief,
        client_messages=tuple(line.text for line in client),
        after_stop=_closing("lines after the stop", after, lm, recorder),
        ask=Ask(text=_summed("request", brief.ask.text, lm, recorder)),
        items=tuple(replace(item, input=BriefText(_cut(item.input, INPUT_CAP)), result=_cut(item.result, RESULT_CAP))
                    for item in tools),
        final=_summed("final reply", brief.final, lm, recorder),
        gaps=gaps,
    )
