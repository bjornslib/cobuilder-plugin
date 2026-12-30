"""One Reading for one session file: the digest of the run, then the interpretation of the stop."""
from __future__ import annotations

import time
from pathlib import Path
from typing import Any

from priority import interpreter
from priority.brief import StopBrief
from priority.brief.builder import assemble_brief
from priority.brief.open_questions import QuestionFileError, load_open_questions
from priority.brief.stop_brief import BUDGET_CHARS
from priority.reading.digest_store import load_digest, save_digest
from priority.reading.long_run import compact_brief, run_digest
from priority.reading.program_scores import program_hash, score_holds
from priority.reading.rolling_digest import retried
from priority.transcripts import read_with_ids
from priority.transcripts.host_transcript_dialect import SessionFileError, host_name

PREDICTION_FIELDS = ("status", "needs_human", "priority", "steps", "abstain")
DIGEST_ATTEMPTS = 3  # the most runs of the Digest call for one stop


class ReadInputError(ValueError):
    """An input of `read_session` that cannot be used: the session file, the program, or the question file."""


def digest_with_retry(lm: Any, brief: StopBrief, log_dir: Path | None) -> Any:
    """Run the Digest call, up to DIGEST_ATTEMPTS times while it fails with a reason that a new try can clear."""
    return retried(lambda: interpreter.DigestRun(lm, log_dir=log_dir)(brief), DIGEST_ATTEMPTS, time.sleep)


def _load_program(program: Path | None) -> interpreter.Interpreter | None:
    """Load the saved program into an Interpreter with no model yet, so a bad file stops the run early."""
    if program is None:
        return None
    if not program.is_file():
        raise ReadInputError(f"no program file at {program}")
    model = interpreter.Interpreter(lm=None)
    try:
        model.load(str(program))
    except Exception as exc:  # noqa: BLE001 (a corrupt file may raise anything)
        raise ReadInputError(f"cannot load program {program}: {exc}") from exc
    return model


def _interpret(brief: Any, model: interpreter.Interpreter | None, log_dir: Path | None,
               session_id: str) -> dict[str, Any]:
    """The fields of `priority interpret` for one brief. A brief that is an Abstain makes no model call."""
    if not isinstance(brief, StopBrief):
        abstain = {"reason": brief.reason, "detail": brief.detail, "raw": ""}
        return {"status": None, "needs_human": None, "priority": None, "steps": [], "abstain": abstain}
    if model is None:
        model = interpreter.Interpreter(lm=None)
    model.lm, model.log_dir, model.session_id = interpreter.interpreter_lm(), log_dir, session_id
    result = model(brief_text=brief.for_model())
    return {name: result[name] for name in PREDICTION_FIELDS}


def _over_budget(brief: Any) -> bool:
    return isinstance(brief, StopBrief) and len(brief.for_model()) > BUDGET_CHARS


def _digest_stop(lm: Any, brief: Any, log_dir: Path | None) -> tuple[Any, Any]:
    """The digest of a run that fits one brief, or the Abstain in its place."""
    if not isinstance(brief, StopBrief):
        return None, interpreter.Abstain(reason=brief.reason, detail=brief.detail)
    result = digest_with_retry(lm, brief, log_dir)
    return (result, None) if isinstance(result, interpreter.RunDigest) else (None, result)


def read_session(session_file: Path, program: Path | None, log_dir: Path | None,
                 open_question: Path | None, stop: int | None) -> dict[str, Any]:
    """Parse the file once, digest the run, interpret the stop, and return one Reading as JSON data.

    The interpreter brief reads the new digest as the current run, or the stored digest as the previous run when
    the new one failed. A run over the budget is read from its rolling digest, its request, its last three tool
    exchanges, and its final reply, so no length is an abstain. A bad input raises ReadInputError before any
    model call."""
    try:
        found, ids = read_with_ids(session_file)
    except (OSError, SessionFileError) as exc:
        raise ReadInputError(f"cannot read the session file {session_file}: {exc}") from exc
    try:
        questions = load_open_questions(open_question) if open_question is not None else None
    except QuestionFileError as exc:
        raise ReadInputError(str(exc)) from exc
    model = _load_program(program)

    previous = load_digest(log_dir, found.session_id)
    lm = interpreter.digest_lm()
    full = assemble_brief(found, stop=stop, previous=previous)
    long = _over_budget(full)
    gaps: tuple[str, ...] = ()
    if long:
        digest, digest_abstain, gaps = run_digest((found, ids), stop, lm, log_dir)
    else:
        digest, digest_abstain = _digest_stop(lm, full, log_dir)
    if digest is not None and log_dir is not None:
        save_digest(log_dir, found.session_id, digest)

    if digest is not None:
        kind, run, label = "digest-current", digest, "CURRENT RUN"
    elif previous is not None:
        kind, run, label = "digest-previous", previous, "PREVIOUS RUN"
    else:
        kind, run, label = "no-digest", None, "PREVIOUS RUN"
    brief = assemble_brief(found, stop=stop, previous=run, digest_label=label, open_questions=questions)
    if long or _over_budget(brief):
        brief = compact_brief(brief, gaps, lm, log_dir)
    fields = _interpret(brief, model, log_dir, found.session_id)
    return {
        "host": host_name(session_file, found.dialect),
        "dialect": found.dialect,
        "score_holds": score_holds(program_hash(program), found.dialect),
        "session_id": found.session_id,
        "leaf_id": found.leaf_id,
        "stop_kind": "question" if questions else "turn_end",
        "brief": kind,
        "digest": digest.model_dump(mode="json") if digest is not None else None,
        "digest_abstain": digest_abstain.model_dump(mode="json") if digest_abstain is not None else None,
        **fields,
    }
