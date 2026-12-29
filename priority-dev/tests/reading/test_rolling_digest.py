"""Slice 5, E0: a digest runs with the lead, at any length. No test here makes a model call.

Contract, per `epic-E0-design.md` ("Rolling digest", "Assessment", and the `rolling_digest.py` signatures):

- `priority.reading.rolling_digest.advance(session_file, log_dir, lm)` folds the records after the saved leaf into
  the digest, saves the state after each part, and returns a `DigestState` (`leaf_id`, `digest`, `gaps`).
- A fold call is a DSPy call on `lm` with the output field `digest` (a `RunDigest`), as the Digest call has.
- A gap is a text that names the record ids of the part that failed.
- `priority advance SESSION_FILE --log-dir DIR` runs `advance` and prints the state as JSON.
- `read_session` gives a long run an assessment: the request, the digest, the last three tool exchanges, and the
  final reply. A request or a final reply that is too long on its own is folded in the same way.
"""
from __future__ import annotations

import json
import re
import time
from pathlib import Path

import pytest

from brief_support import require
from interpret_support import Always, dspy, no_live_call  # noqa: F401  (the guard is autouse)
from pi_session_support import assistant, call_block, session_line, tool_result, user, write_session
from read_support import DIGEST, PROPOSAL, install, run_cli

CALL_LIMIT = 200_000  # one brief budget of 160,000 characters, plus the prompt and the digest so far
FOLDED = "FOLDED-DIGEST-4c1a the run so far."


class Recorder(Always):
    """A scripted model that keeps the text of each call. It raises on a call that holds `poison`, and it
    raises `KeyboardInterrupt`, which stands for a killed process, on call number `kill_at`."""

    def __init__(self, reply: dict | None = None, *, poison: str | None = None, kill_at: int | None = None):
        super().__init__(reply or {"digest": json.dumps({**DIGEST, "ran": FOLDED})})
        self.poison, self.kill_at, self.calls = poison, kill_at, []

    def forward(self, prompt=None, messages=None, **kwargs):
        text = "\n".join(str(m.get("content")) for m in messages or []) or str(prompt)
        self.calls.append(text)
        if len(self.calls) == self.kill_at:
            raise KeyboardInterrupt
        if self.poison is not None and self.poison in text:
            raise RuntimeError("the model service refused this part")
        return super().forward(prompt=prompt, messages=messages, **kwargs)

    def saw(self, mark: str) -> bool:
        return any(mark in text for text in self.calls)


@pytest.fixture(autouse=True)
def _no_pause(monkeypatch):
    monkeypatch.setattr(time, "sleep", lambda seconds: None)


def rolling():
    return require("priority.reading.rolling_digest")


def advance(session: Path, log_dir: Path, lm):
    return rolling().advance(session, log_dir, lm)


def block(mark: str, size: int) -> str:
    """About `size` characters that repeat `mark`, so that each cut piece of the text still holds it."""
    unit = f"{mark} lorem ipsum dolor sit amet. "
    return unit * max(1, size // len(unit))


def segments(tag: str, count: int, size: int = 5_000) -> tuple[str, list[str]]:
    """A long text of `count` segments, and the mark of each."""
    marks = [f"{tag}{i:04d}q" for i in range(count)]
    return "".join(block(mark, size) for mark in marks), marks


class Run:
    """A Pi session that grows: a request, tool exchanges, and a final reply."""

    def __init__(self, path: Path, request: str = "REQUEST-7d2e build the exporter."):
        self.path, self.count = path, 0
        self.lines = [session_line("rolling-run"), user("u0", None, request)]
        self.parent = "u0"

    def exchange(self, size: int = 200) -> str:
        """Add one tool call and its result. Return the mark that the result repeats."""
        n, self.count = self.count, self.count + 1
        call, result, mark = f"call{n:04d}", f"rec{n:04d}", f"mark{n:04d}q"
        self.lines.append(assistant(call, self.parent, call_block(f"t{n}", "bash", {"command": f"cat log{n}"})))
        self.lines.append(tool_result(result, call, f"t{n}", "bash", block(mark, size)))
        self.parent = result
        return mark

    def reply(self, entry_id: str = "final", text: str = "FINAL-91bc the exporter is built.") -> None:
        self.lines.append(assistant(entry_id, self.parent, {"type": "text", "text": text}))
        self.parent = entry_id

    def write(self) -> Path:
        return write_session(self.path, *self.lines)


def long_run(tmp_path: Path, exchanges: int, size: int, **kwargs) -> tuple[Run, list[str]]:
    run = Run(tmp_path / "run.jsonl", **kwargs)
    marks = [run.exchange(size) for _ in range(exchanges)]
    run.reply()
    run.write()
    return run, marks


def assert_calls_fit(lm: Recorder) -> None:
    largest = max(map(len, lm.calls))
    assert largest <= CALL_LIMIT, f"one call holds {largest} characters"


# ---- advance: every record reaches a model call ----------------------------------

def test_a_run_of_five_million_characters_is_folded_in_parts_that_each_fit_one_call(tmp_path):
    run, marks = long_run(tmp_path, 100, 50_000)
    lm = Recorder()
    state = advance(run.path, tmp_path / "log", lm)
    lost = [mark for mark in marks if not lm.saw(mark)]
    assert not lost, f"{len(lost)} records reached no call, first {lost[:3]}"
    assert lm.saw("REQUEST-7d2e") and lm.saw("FINAL-91bc")
    assert_calls_fit(lm)
    assert (state.leaf_id, state.gaps, state.digest.ran) == ("final", (), FOLDED)


def test_each_part_is_folded_into_the_digest_of_the_parts_before_it(tmp_path):
    run, _ = long_run(tmp_path, 8, 100_000)
    lm = Recorder()
    advance(run.path, tmp_path / "log", lm)
    assert len(lm.calls) > 1, "800,000 characters went in one call"
    assert FOLDED not in lm.calls[0]
    assert all(FOLDED in text for text in lm.calls[1:]), "a later part was not folded into the digest so far"


def test_one_record_of_a_million_characters_is_cut_into_pieces(tmp_path):
    words = [f"w{i:06d}q" for i in range(111_112)]  # 1,000,008 characters, each word once
    run = Run(tmp_path / "run.jsonl")
    run.reply("huge", " ".join(words))
    run.reply()
    run.write()
    lm = Recorder()
    state = advance(run.path, tmp_path / "log", lm)
    seen = {word for text in lm.calls for word in re.findall(r"w\d{6}q", text)}
    lost = sorted(set(words) - seen)
    # A cut may fall inside a word, so one word for each cut is allowed to be in two halves.
    assert len(lost) < len(lm.calls), f"{len(lost)} words of the record reached no call, first {lost[:3]}"
    assert len(lm.calls) > 1
    assert_calls_fit(lm)
    assert (state.leaf_id, state.gaps) == ("final", ())


# ---- advance: a part that fails ----------------------------------------------------

def test_a_part_that_fails_is_tried_three_times_then_named_as_a_gap_and_the_run_goes_on(tmp_path):
    run, marks = long_run(tmp_path, 10, 100_000)
    lm = Recorder(poison=marks[4])
    state = advance(run.path, tmp_path / "log", lm)
    assert sum(marks[4] in text for text in lm.calls) == 3
    assert len(state.gaps) == 1, f"gaps: {state.gaps}"
    assert "rec0004" in state.gaps[0], f"the gap does not name the record: {state.gaps[0]}"
    assert all(lm.saw(mark) for mark in marks[5:]), "the run stopped at the failed part"
    assert state.leaf_id == "final"


def test_a_later_run_keeps_the_gap_and_does_not_try_the_failed_part_again(tmp_path):
    run, marks = long_run(tmp_path, 10, 100_000)
    first = advance(run.path, tmp_path / "log", Recorder(poison=marks[4]))
    run.reply("later", "LATER-reply.")
    run.write()
    lm = Recorder()
    state = advance(run.path, tmp_path / "log", lm)
    assert not lm.saw(marks[4])
    assert state.gaps == first.gaps and state.leaf_id == "later"


def test_a_model_service_that_stays_down_leaves_no_saved_gap(tmp_path):
    run, marks = long_run(tmp_path, 10, 100_000)
    log_dir = tmp_path / "log"
    down = Recorder()
    works = down.forward
    down.forward = lambda *a, **k: works(*a, **k) if len(down.calls) < 3 else refuse(down, *a, **k)
    assert advance(run.path, log_dir, down).gaps, "the run itself names what it could not fold"
    lm = Recorder()
    state = advance(run.path, log_dir, lm)
    assert (state.leaf_id, state.gaps) == ("final", ())
    lost = [mark for mark in marks if not lm.saw(mark) and not any(mark in text for text in down.calls[:3])]
    assert not lost, f"the outage lost the records {lost}"
    assert FOLDED in lm.calls[0], "the parts before the outage were folded again"


def refuse(lm: Recorder, *args, **kwargs):
    lm.calls.append("refused")
    raise RuntimeError("402: the account has no credit")


# ---- advance: the saved leaf --------------------------------------------------------

def test_the_next_run_reads_only_the_records_after_the_saved_leaf(tmp_path):
    run, marks = long_run(tmp_path, 4, 30_000)
    advance(run.path, tmp_path / "log", Recorder())
    added = run.exchange(30_000)
    run.reply("later", "LATER-reply.")
    run.write()
    lm = Recorder()
    state = advance(run.path, tmp_path / "log", lm)
    assert lm.saw(added) and lm.saw("LATER-reply")
    assert [mark for mark in marks if lm.saw(mark)] == [], "records of the run before were sent again"
    assert FOLDED in lm.calls[0], "the new part was not folded into the saved digest"
    assert state.leaf_id == "later"


def test_a_run_with_nothing_new_makes_no_model_call(tmp_path):
    run, _ = long_run(tmp_path, 2, 1_000)
    first = advance(run.path, tmp_path / "log", Recorder())
    lm = Recorder()
    assert advance(run.path, tmp_path / "log", lm) == first
    assert lm.calls == []


def test_after_a_kill_the_next_run_goes_on_from_the_saved_leaf(tmp_path):
    run, marks = long_run(tmp_path, 10, 100_000)
    killed = Recorder(kill_at=4)
    with pytest.raises(KeyboardInterrupt):
        advance(run.path, tmp_path / "log", killed)
    done = [mark for mark in marks if any(mark in text for text in killed.calls[:-1])]
    assert done, "no part was folded before the kill"
    lm = Recorder()
    state = advance(run.path, tmp_path / "log", lm)
    assert [mark for mark in done if lm.saw(mark)] == [], "parts that were saved were folded again"
    assert all(lm.saw(mark) for mark in marks if mark not in done), "records were skipped after the kill"
    assert (state.leaf_id, state.gaps) == ("final", ())


def test_each_session_has_its_own_state(tmp_path):
    first, _ = long_run(tmp_path, 1, 1_000)
    advance(first.path, tmp_path / "log", Recorder())
    other = write_session(tmp_path / "other.jsonl", session_line("other-run"), user("u0", None, "OTHER-request."),
                          assistant("final", "u0", {"type": "text", "text": "Done."}))
    lm = Recorder()
    advance(other, tmp_path / "log", lm)
    assert lm.saw("OTHER-request"), "the state of another session hid the records of this one"
    assert not lm.saw(FOLDED)


def test_priority_advance_folds_the_session_and_prints_its_state(monkeypatch, capsys, tmp_path):
    run, _ = long_run(tmp_path, 2, 1_000)
    lm = Recorder()
    monkeypatch.setattr(require("priority.interpreter"), "digest_lm", lambda *a, **k: lm)
    try:
        code = require("priority.cli").main(["advance", str(run.path), "--log-dir", str(tmp_path / "log")])
    except SystemExit as exc:  # argparse ends so on a command that it does not know
        code = exc.code
    assert code == 0, capsys.readouterr().err
    printed = json.loads(capsys.readouterr().out)
    assert (printed["leaf_id"], printed["digest"]["ran"], printed["gaps"]) == ("final", FOLDED, [])


# ---- the assessment -----------------------------------------------------------------

class Rig:
    """The two models of `read_session`, each with the text of every call."""

    def __init__(self, **digest):
        self.order: list[str] = []
        self.digest, self.interpreter = Recorder(**digest), Recorder(PROPOSAL)


def assess(monkeypatch, rig: Rig, path: Path, log_dir: Path | None) -> dict:
    install(monkeypatch, rig)
    return require("priority.reading.read_session").read_session(path, None, log_dir, None, None)


def assessment_of(rig: Rig, reading: dict) -> str:
    """The text that the interpreter model got, once the Reading holds a digest and an assessment."""
    assert reading["abstain"] is None, f"abstain: {reading['abstain']}"
    assert reading["status"] == "waiting_answer"
    assert reading["brief"] == "digest-current" and reading["digest"]["ran"] == FOLDED
    assert len(rig.interpreter.calls) == 1
    assert_calls_fit(rig.interpreter)
    assert_calls_fit(rig.digest)
    return rig.interpreter.calls[0]


@pytest.mark.parametrize("stored", [True, False], ids=["with-log-dir", "no-log-dir"])
def test_a_run_of_five_million_characters_gets_a_digest_and_an_assessment(monkeypatch, tmp_path, stored):
    run, marks = long_run(tmp_path, 100, 50_000)
    rig = Rig()
    text = assessment_of(rig, assess(monkeypatch, rig, run.path, tmp_path / "log" if stored else None))
    assert "REQUEST-7d2e" in text and "FINAL-91bc" in text and FOLDED in text
    assert all(mark in text for mark in marks[-3:]), "the last three tool exchanges are not in the assessment"
    assert marks[0] not in text and marks[50] not in text
    assert all(rig.digest.saw(mark) for mark in marks)


def test_a_long_request_and_a_long_final_reply_are_folded_and_the_run_is_assessed(monkeypatch, tmp_path):
    request, request_marks = segments("ask", 200)
    final, final_marks = segments("end", 200)
    run = Run(tmp_path / "run.jsonl", request=request)
    run.exchange()
    run.reply(text=final)
    rig = Rig()
    assessment_of(rig, assess(monkeypatch, rig, run.write(), tmp_path / "log"))
    lost = [mark for mark in request_marks + final_marks if not rig.digest.saw(mark)]
    assert not lost, f"{len(lost)} segments reached no digest call, first {lost[:3]}"


def test_a_long_line_after_the_final_reply_is_folded_and_the_run_is_assessed(monkeypatch, tmp_path):
    later, later_marks = segments("aft", 100)
    run, _ = long_run(tmp_path, 3, 1_000)
    run.lines.append(user("u9", run.parent, later))
    run.write()
    rig = Rig()
    reading = assess(monkeypatch, rig, run.path, tmp_path / "log")
    assert reading["abstain"] is None, f"abstain: {reading['abstain']}"
    assert_calls_fit(rig.interpreter)
    lost = [mark for mark in later_marks if not rig.digest.saw(mark)]
    assert not lost, f"{len(lost)} segments reached no digest call, first {lost[:3]}"


def test_a_secret_in_a_record_reaches_no_digest_call(tmp_path):
    secret = "sk-or-v1-" + "a1b2c3d4" * 8
    run = Run(tmp_path / "run.jsonl", request=f"REQUEST-7d2e use {secret} for it.")
    run.reply(text=f"FINAL-91bc I used {secret}.")
    run.write()
    lm = Recorder()
    advance(run.path, tmp_path / "log", lm)
    assert lm.saw("REQUEST-7d2e") and lm.saw("FINAL-91bc")
    assert not lm.saw(secret)


def test_the_last_three_tool_exchanges_of_any_size_give_no_abstain(monkeypatch, tmp_path):
    run, marks = long_run(tmp_path, 3, 1_000_000)
    rig = Rig()
    assessment_of(rig, assess(monkeypatch, rig, run.path, tmp_path / "log"))
    assert all(rig.digest.saw(mark) for mark in marks)


def test_the_assessment_of_a_run_with_a_failed_part_names_the_gap(monkeypatch, tmp_path):
    run, marks = long_run(tmp_path, 10, 100_000)
    rig = Rig(poison=marks[2])
    text = assessment_of(rig, assess(monkeypatch, rig, run.path, tmp_path / "log"))
    assert "rec0002" in text, "the gap is not named in the assessment"


def two_long_stops(tmp_path: Path) -> tuple[Path, list[str], list[str]]:
    """A session of two stops, each over the budget. Return it with the marks of each stretch."""
    run = Run(tmp_path / "run.jsonl")
    first = [run.exchange(50_000) for _ in range(4)]
    run.reply("stop1", "FIRSTREPLY the first part is done.")
    run.lines.append(user("u1", run.parent, "Now do the second part."))
    run.parent = "u1"
    second = [run.exchange(50_000) for _ in range(4)]
    run.reply("stop2", "SECONDREPLY the second part is done.")
    return run.write(), first, second


@pytest.mark.parametrize("folded", [False, True], ids=["no-state", "state-past-the-stop"])
def test_an_earlier_stop_of_a_long_run_is_assessed_from_its_own_records_and_saves_no_state(monkeypatch, capsys,
                                                                                          tmp_path, folded):
    session, first, second = two_long_stops(tmp_path)
    log_dir = tmp_path / "log"
    if folded:
        advance(session, log_dir, Recorder())
    rig = Rig()
    code, out, err = run_cli(monkeypatch, capsys, rig, str(session), "--stop", "1", "--log-dir", str(log_dir))
    assert code == 0, err
    text = assessment_of(rig, json.loads(out))
    assert "FIRSTREPLY" in text and all(rig.digest.saw(mark) for mark in first)
    later = [mark for mark in [*second, "SECONDREPLY"] if rig.digest.saw(mark) or mark in text]
    assert not later, f"records after stop 1 reached a model: {later}"
    after = Recorder()
    state = advance(session, log_dir, after)
    assert state.leaf_id == "stop2"
    if folded:
        assert after.calls == [], "the read of an earlier stop moved the saved leaf back"
    else:
        assert all(after.saw(mark) for mark in [*first, *second]), "the read of an earlier stop saved a state"


def test_a_stop_adds_only_the_part_after_the_saved_leaf(monkeypatch, tmp_path):
    run, marks = long_run(tmp_path, 8, 50_000)
    advance(run.path, tmp_path / "log", Recorder())
    added = run.exchange(50_000)
    run.reply("later", "LATER-reply.")
    rig = Rig()
    assessment_of(rig, assess(monkeypatch, rig, run.write(), tmp_path / "log"))
    assert rig.digest.saw(added)
    assert [mark for mark in marks[:5] if rig.digest.saw(mark)] == [], "the stop digested the whole run again"
