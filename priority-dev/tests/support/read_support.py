"""Helpers for the slice 7 tests, `priority read` (E3). No test here makes a live model call.

The contract that these helpers serve (`03-program-design.md`, E3 and "Types & signatures"):

- `priority.reading.read_session.read_session(session_file, program, log_dir, open_question, stop)` returns the
  Reading as a dict. It parses the file once, builds the digest brief with the digest model as the shrink model,
  runs `DigestRun`, builds the interpreter brief from the same transcript with the new digest as the current run
  and with no shrink model, runs the `Interpreter`, and returns one Reading.
- The two models come from `priority.interpreter.digest_lm()` and `priority.interpreter.interpreter_lm()`, as the
  `digest` and `interpret` commands call them. The tests replace both factories with scripted DummyLMs.
- `priority read SESSION_FILE [--program FILE] [--log-dir DIR] [--open-question FILE] [--stop N]` prints the Reading.
"""
from __future__ import annotations

import dataclasses
import importlib
import importlib.util
import json
import time
from pathlib import Path

from brief_support import Transcript, require
from digest_support import DIGEST, digest_reply, short_reply  # noqa: F401  (re-exported)
from interpret_support import DONE, DummyLM, no_live_call, propose, step  # noqa: F401  (re-exported)
from interpret_support import interpreter_api  # noqa: F401  (re-exported)
from probe_support import read_calls  # noqa: F401  (re-exported)
from propose_support import propose_of

READING_KEYS = {"host", "dialect", "score_holds", "session_id", "leaf_id", "stop_kind", "brief", "digest",
                "digest_abstain", "status", "needs_human", "priority", "steps", "abstain"}

PROPOSAL = propose([step("reply")], status="waiting_answer", needs_human=True, priority="P1")


class Tagged(DummyLM):
    """A scripted model that notes each call in a list shared with the other model. The first `fails` calls raise."""

    def __init__(self, tag: str, order: list[str], replies: list[dict], fails: int = 0):
        super().__init__(replies)
        self.tag, self.order, self.fails, self.attempts = tag, order, fails, 0

    def forward(self, prompt=None, messages=None, **kwargs):
        self.order.append(self.tag)
        self.attempts += 1
        if self.attempts <= self.fails:
            raise RuntimeError("the model service is down")
        return super().forward(prompt=prompt, messages=messages, **kwargs)


class Rig:
    """The digest model and the interpreter model of one test, with one shared record of the call order."""

    def __init__(self, digest: list[dict] | None = None, interpreter: list[dict] | None = None,
                 digest_fails: int = 0):
        self.order: list[str] = []
        self.digest = Tagged("digest-lm", self.order, digest if digest is not None else [digest_reply()],
                             fails=digest_fails)
        self.interpreter = Tagged("interpreter-lm", self.order,
                                  interpreter if interpreter is not None else [PROPOSAL])

    @property
    def silent(self) -> bool:
        """True when neither model was called."""
        return self.order == []


def read_module():
    return require("priority.reading.read_session")


def install(monkeypatch, rig: Rig) -> None:
    """Put the scripted models in place of the two model factories. Never sleeps between digest attempts."""
    interpreter, cli = require("priority.interpreter"), require("priority.cli")
    targets = [interpreter, cli]
    if importlib.util.find_spec("priority.reading.read_session") is not None:
        targets.append(importlib.import_module("priority.reading.read_session"))
    for target in targets:
        monkeypatch.setattr(target, "digest_lm", lambda *a, **k: rig.digest, raising=target is interpreter)
        monkeypatch.setattr(target, "interpreter_lm", lambda *a, **k: rig.interpreter, raising=target is interpreter)
    monkeypatch.setattr(time, "sleep", lambda seconds: None)


def _default(value):
    if hasattr(value, "model_dump"):
        return value.model_dump(mode="json")
    if dataclasses.is_dataclass(value):
        return dataclasses.asdict(value)
    raise TypeError(f"{type(value).__name__} is not JSON data")


def jsonable(reading) -> dict:
    """The Reading as the JSON data that `priority read` prints."""
    return json.loads(json.dumps(reading, default=_default))


def read(monkeypatch, rig: Rig, path: Path, *, program=None, log_dir=None, open_question=None, stop=None) -> dict:
    """Call `read_session` with the scripted models in place. Return the Reading as JSON data."""
    install(monkeypatch, rig)
    reading = read_module().read_session(path, program, log_dir, open_question, stop)
    assert isinstance(reading, dict), f"read_session returned {type(reading).__name__}, not a dict"
    return jsonable(reading)


def run_cli(monkeypatch, capsys, rig: Rig, *argv: str):
    """Run `priority read ARGV` in process with the scripted models. Return the exit code, stdout, and stderr."""
    install(monkeypatch, rig)
    cli = require("priority.cli")
    try:
        code = cli.main(["read", *argv])
    except SystemExit as exc:
        code = exc.code
    captured = capsys.readouterr()
    return code, captured.out, captured.err


def rows(log_dir: Path, stage: str) -> list[dict]:
    """The call rows of one stage, in order."""
    return [row for row in read_calls(log_dir) if row["stage"] == stage]


def sent(log_dir: Path, stage: str) -> str:
    """The text that the model of one stage received, for the first call of the stage."""
    found = rows(log_dir, stage)
    assert found, f"no call of the stage {stage!r} in the call store"
    return found[0]["rendered_input"]


def stored_digest(log_dir: Path, session_id: str) -> Path:
    return log_dir / "digests" / f"{session_id}.json"


SAVED = "SAVED-PROGRAM-MARKER-7f3a: read the stop and propose the steps."


def write_program(path: Path) -> Path:
    """Save a real Interpreter whose propose instruction holds the marker."""
    program = interpreter_api().Interpreter(lm=None)
    predictor = propose_of(program)
    predictor.signature = predictor.signature.with_instructions(SAVED)
    program.save(str(path))
    return path


def two_stops(path: Path) -> Path:
    """A Claude Code session of two stops. Stop 1 holds FIRSTREPLY and stop 2 holds SECONDREPLY."""
    t = Transcript()
    t.human("Do the first thing.")
    t.reply("FIRSTREPLY the first thing is done.")
    t.human("Now do the second thing.")
    t.reply("SECONDREPLY the second thing is done.")
    return t.write(path)


def error_lines(err: str) -> list[str]:
    return [line for line in err.splitlines() if line.strip()]
