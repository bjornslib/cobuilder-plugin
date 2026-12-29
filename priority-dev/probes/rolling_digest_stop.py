"""One stop of the rolling digest probe: the advance of the host, the read at the stop, the reference, the judge.

Session text stays in a temp folder that is removed with the stop. The result holds ids, counts, times, and scores.
The environment names the models, so import this module only after it is set.
"""
from __future__ import annotations

import json
import shutil
import tempfile
import threading
import time
from dataclasses import replace
from pathlib import Path

import dspy

from priority import interpreter
from priority import model_settings as config
from priority.brief.builder import assemble_brief
from priority.brief.find_stop import classify, find_stops
from priority.evaluation import metric
from priority.interpreter.call_log import CallRecorder
from priority.reading import read_session as reading
from priority.reading.rolling_digest import fold_transcript
from priority.transcripts import read_with_ids

PROGRAM = Path(__file__).resolve().parent / "programs" / "gepa-armC3s-seeded-budget5-seed7.json"
REFERENCE_MODEL = "openrouter/moonshotai/kimi-k3.1-pro"
ADVANCE_CHARS = 40_000  # the host starts `advance` when the session file has this many new characters

_seen = threading.local()
_interpret = reading._interpret


def _keep_brief(brief, *args):
    """`read_session` does not return the brief that the interpreter read, and the judge needs it."""
    _seen.brief = brief.for_model() if hasattr(brief, "for_model") else ""
    return _interpret(brief, *args)


reading._interpret = _keep_brief


def _lines(path: Path) -> list[tuple[str | None, str]]:
    """Each line of a session file with the id that `read_with_ids` gives its records."""
    found = []
    for line in path.read_text(errors="replace").splitlines(keepends=True):
        try:
            entry = json.loads(line)
            found.append((entry.get("uuid") or entry.get("id"), line))
        except (json.JSONDecodeError, AttributeError):
            found.append((None, line))
    return found


def cut_at_stop(path: Path, stop: int, folder: Path) -> Path:
    """A copy of the session file that ends with the run of the stop, as the file was when the stop came."""
    transcript, ids = read_with_ids(path)
    target = find_stops(transcript.records)[stop - 1]
    end = next((i for i in range(target + 1, len(ids)) if classify(transcript.records[i]) in ("human", "agent")),
               len(ids))
    lines = _lines(path)
    last = max(number for number, (entry_id, _) in enumerate(lines) if entry_id == ids[end - 1])
    cut = folder / path.name
    cut.write_text("".join(line for _, line in lines[:last + 1]))
    return cut


def _advance_points(path: Path, ids: tuple[str, ...]) -> list[int]:
    """The record counts at which the host would have started `advance` while the lead worked."""
    ends, size = {}, 0
    for entry_id, line in _lines(path):
        size += len(line)
        if entry_id is not None:
            ends[entry_id] = size
    points, folded = [], 0
    for index, record_id in enumerate(ids):
        last_of_id = index + 1 == len(ids) or ids[index + 1] != record_id
        if last_of_id and ends[record_id] - folded >= ADVANCE_CHARS:
            points.append(index + 1)
            folded = ends[record_id]
    return points


def _advance(path: Path, log_dir: Path) -> int:
    transcript, ids = read_with_ids(path)
    points = _advance_points(path, ids)
    lm = interpreter.digest_lm()
    for count in points:
        fold_transcript(replace(transcript, records=transcript.records[:count]), ids[:count], log_dir, lm)
    return len(points)


def _call_rows(log_dir: Path, phase: str) -> list[dict]:
    """The numbers of each call row. An error keeps its first word only, because the rest may hold text."""
    path = log_dir / "calls.jsonl"
    rows = [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []
    return [{"phase": phase, "stage": row["stage"], "model": row["model_id"],
             "seconds": round(row["seconds"], 2), "prompt_tokens": row.get("prompt_tokens") or 0,
             "completion_tokens": row.get("completion_tokens") or 0,
             "error": row["error"].split(":")[0] if row.get("error") else None} for row in rows]


def _reference(full: str, log_dir: Path) -> dict:
    """The reference payload: the same program on a stronger model, which reads the whole run uncut."""
    lm = dspy.LM(REFERENCE_MODEL, api_key=config.load_key(), api_base=config.base_url(), temperature=0.0,
                 max_tokens=64000, timeout=600, num_retries=3, cache=False)
    model = interpreter.Interpreter(lm, log_dir=log_dir)
    model.load(str(PROGRAM))
    model.lm = lm
    for _ in range(2):
        result = model(brief_text=full)
        if result.abstain is None:
            break
    return {"priority": result.priority, "steps": result.steps, "abstain": result.abstain}


def _judge(brief: str, predicted: dict, reference: dict, log_dir: Path) -> float | None:
    """The metric score of one assessment, or None when the judge failed on every try."""
    example = {"brief_text": brief, "priority": reference["priority"], "expected_payloads": reference["steps"]}
    recorder = CallRecorder(log_dir, stop="judge")
    recorder.stage = "judge"
    try:
        with dspy.context(callbacks=[recorder]):
            return metric.score(example, predicted)[0]
    except metric.JudgeFailure:
        return None
    finally:
        recorder.commit(True)


def _assess(cut: Path, long: bool, folder: Path, result: dict) -> tuple[dict, str]:
    """The advance of a long stop, then the timed read at the stop, as the server runs them."""
    logs = folder / "stop"
    started = time.perf_counter()
    result["advances"] = _advance(cut, logs) if long else 0
    result["advance_seconds"] = round(time.perf_counter() - started, 2)
    before = len(_call_rows(logs, "advance"))
    result["calls"] = _call_rows(logs, "advance")
    started = time.perf_counter()
    found = reading.read_session(cut, PROGRAM, logs, None, None)
    result["read_seconds"] = round(time.perf_counter() - started, 2)
    result["calls"] += _call_rows(logs, "read")[before:]
    state = logs / "digests" / f"{found['session_id']}.state.json"
    result["gaps"] = len(json.loads(state.read_text())["gaps"]) if state.exists() else 0
    result["digest"] = found["brief"]
    result["digest_abstain"] = (found["digest_abstain"] or {}).get("reason")
    result["abstain"] = (found["abstain"] or {}).get("reason")
    result["input_chars"] = len(_seen.brief)
    return found, _seen.brief


def run_stop(item: dict) -> dict:
    """The result of one sampled stop. It holds no session text and no path."""
    result = {key: item[key] for key in ("group", "host", "session", "stop", "brief_chars")}
    folder = Path(tempfile.mkdtemp(prefix="rolling-digest-"))
    try:
        cut = cut_at_stop(Path(item["path"]), item["stop"], folder)
        full = assemble_brief(read_with_ids(cut)[0]).for_model()
        result["cut_chars"] = len(full)
        found, brief = _assess(cut, item["group"] == "long", folder, result)
        reference = _reference(full, folder / "reference")
        result["calls"] += _call_rows(folder / "reference", "reference")
        result["reference_abstain"] = (reference["abstain"] or {}).get("reason")
        if reference["abstain"] is not None:
            result["score"] = None
        elif found["abstain"] is not None:
            result["score"] = 0.0
        else:
            result["score"] = _judge(brief, found, reference, folder / "judge")
            result["calls"] += _call_rows(folder / "judge", "judge")
    finally:
        shutil.rmtree(folder, ignore_errors=True)
    return result
