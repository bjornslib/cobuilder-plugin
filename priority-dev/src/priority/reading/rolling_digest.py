"""The rolling digest: the records of a session folded into one digest, in parts that each fit one model call."""
from __future__ import annotations

import json
import logging
import os
import time
from pathlib import Path
from typing import Any, Callable, Iterator, Sequence

import dspy
from pydantic import BaseModel

from priority.brief.redact import redact
from priority.brief.stop_brief import digest_lines
from priority.interpreter import Abstain, RunDigest
from priority.interpreter.call_log import CallRecorder, guarded
from priority.reading.digest_store import digest_path
from priority.transcripts import read_with_ids
from priority.transcripts.priority_dev_transcript_writer import (
    AgentRecord,
    PriorityTranscript,
    ToolResultsRecord,
    TranscriptRecord,
)

log = logging.getLogger("priority.reading.rolling_digest")

PART_CHARS = 150_000  # the records of one call. With the digest so far and the prompt, a call holds at most 200,000
SO_FAR_CHARS = 40_000
ATTEMPTS = 3  # the most runs of the fold call for one part
RETRY_REASONS = ("invalid_output", "model_error")
RETRY_PAUSE_SECONDS = 2  # the pause before the second attempt, doubled before the third, so a rate limit can clear


class DigestState(BaseModel):
    """One file for each session, beside its digest."""
    leaf_id: str  # the last record that the digest holds
    digest: RunDigest
    gaps: tuple[str, ...] = ()  # the record range of each part that failed


class Fold(dspy.Signature):
    """Fold the next part of the run of a coding agent into the digest of the parts before it.
    Keep each question that the agent left open."""
    digest_so_far: str = dspy.InputField(desc="The digest of the parts before this one. Empty for the first part.")
    new_records: str = dspy.InputField()
    digest: RunDigest = dspy.OutputField()


_fold = dspy.Predict(Fold)


def retried(call: Callable[[], Any], attempts: int, sleep: Callable[[float], None]) -> Any:
    """Run a model call, up to `attempts` times while it fails with a reason that a new try can clear."""
    for attempt in range(attempts):
        if attempt:
            sleep(RETRY_PAUSE_SECONDS * 2 ** (attempt - 1))
        result = call()
        if getattr(result, "reason", None) not in RETRY_REASONS:
            break
    return result


def _record_text(record: TranscriptRecord) -> str:
    if isinstance(record, AgentRecord):
        return "\n".join(
            f"[agent] {block.get('text', '')}" if block.get("type") == "text"
            else f"[tool {block.get('name', '')}] {json.dumps(block.get('input', {}))}"
            for block in record.blocks if block.get("type") in ("text", "tool_use"))
    if isinstance(record, ToolResultsRecord):
        return "\n".join(f"[result] {text}" for text, _ in record.results.values())
    return f"[{type(record).__name__.removesuffix('Record').lower()}] {record.text}"


def _pieces(units: Sequence[tuple[str, str]]) -> Iterator[tuple[str, str, bool]]:
    """Each record as (id, text, whether the text ends the record), with no text over one part."""
    for record_id, text in units:
        for start in range(0, len(text) or 1, PART_CHARS):
            yield record_id, text[start:start + PART_CHARS], start + PART_CHARS >= len(text)


def _parts(units: Sequence[tuple[str, str]]) -> Iterator[list[tuple[str, str, bool]]]:
    part: list[tuple[str, str, bool]] = []
    size = 0
    for piece in _pieces(units):
        if part and size + len(piece[1]) > PART_CHARS:
            yield part
            part, size = [], 0
        part.append(piece)
        size += len(piece[1]) + 1
    if part:
        yield part


def fold_units(units: Sequence[tuple[str, str]], state: DigestState, lm: Any, recorder: CallRecorder
               ) -> Iterator[tuple[bool, DigestState]]:
    """Fold (id, text) records into the state. After each part, yield whether the state can be saved, and the state.

    It can when a record ended in the part and the part was folded. So a gap is saved with the next part that works, and
    while the model service is down nothing is saved: the next run folds those records again."""
    for part in _parts(units):
        so_far = "\n".join(digest_lines(state.digest)) if state.digest.ran or state.digest.result else ""
        records = "\n".join(text for _, text, _ in part)

        def call() -> Any:
            adapter = dspy.ChatAdapter(use_json_adapter_fallback=False)
            with dspy.context(lm=lm, adapter=adapter, callbacks=[recorder]):
                reply = guarded(recorder, "fold", _fold, digest_so_far=so_far[:SO_FAR_CHARS], new_records=records)
            return reply if isinstance(reply, Abstain) else reply.digest

        result = retried(call, ATTEMPTS, time.sleep)
        if isinstance(result, Abstain):
            first, last = part[0][0], part[-1][0]
            gap = f"record {first}" if first == last else f"records {first} to {last}"
            state = state.model_copy(update={"gaps": (*state.gaps, gap)})
        else:
            state = state.model_copy(update={"digest": result})
        ended = [record_id for record_id, _, ends in part if ends]
        if ended:
            state = state.model_copy(update={"leaf_id": ended[-1]})
        yield bool(ended) and not isinstance(result, Abstain), state


def empty_state() -> DigestState:
    return DigestState(leaf_id="", digest=RunDigest(ran="", result=""))


def _units(transcript: PriorityTranscript, ids: Sequence[str]) -> list[tuple[str, str]]:
    """The redacted text of each record id, in order. Records of one id are one unit."""
    units: list[tuple[str, str]] = []
    for record_id, record in zip(ids, transcript.records):
        text = redact(_record_text(record))
        if units and units[-1][0] == record_id:
            units[-1] = (record_id, f"{units[-1][1]}\n{text}")
        else:
            units.append((record_id, text))
    return units


def _state_path(log_dir: Path, session_id: str) -> Path:
    return digest_path(log_dir, session_id).with_name(f"{session_id}.state.json")


def _load_state(path: Path) -> DigestState | None:
    if not path.exists():
        return None
    try:
        return DigestState.model_validate_json(path.read_text())
    except (OSError, ValueError) as error:  # a pydantic ValidationError is a ValueError
        log.warning("the digest state %s cannot be used, so the digest starts again: %s", path, error)
        return None


def _save_state(path: Path, state: DigestState) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f"{path.name}.{os.getpid()}.tmp")  # the host may read and advance at once
    temporary.write_text(state.model_dump_json(indent=2))
    os.replace(temporary, path)


def fold_transcript(transcript: PriorityTranscript, ids: Sequence[str], log_dir: Path | None, lm: Any, *,
                    keep_state: bool = True) -> DigestState:
    """Fold the records after the saved leaf into the digest, and save the state after each part that was folded."""
    path = _state_path(log_dir, transcript.session_id) if log_dir is not None and keep_state else None
    units = _units(transcript, ids)
    state = _load_state(path) if path is not None else None
    held = [record_id for record_id, _ in units]
    if state is not None and state.leaf_id in held:
        units = units[held.index(state.leaf_id) + 1:]
    else:  # no state, or the session went back to before the saved leaf
        state = empty_state()
    recorder = CallRecorder(log_dir, session_id=transcript.session_id)
    for whole, state in fold_units(units, state, lm, recorder):
        if whole and path is not None:
            _save_state(path, state)
    return state


def advance(session_file: Path, log_dir: Path, lm: dspy.LM) -> DigestState:
    return fold_transcript(*read_with_ids(session_file), log_dir, lm)
