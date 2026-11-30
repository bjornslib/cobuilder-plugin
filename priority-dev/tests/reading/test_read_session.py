"""Slice 7, E3: `read_session` gives one Reading for one session file.

Contract, per `03-program-design.md` (E3, "Types & signatures", "Call stack") and `02-architecture.md`:

- `read_session(session_file, program, log_dir, open_question, stop)` has no dialect parameter. It names the dialect
  and the host from the file, and it returns the Reading as a dict: `host`, `dialect`, `score_holds`, `session_id`,
  `leaf_id`, `stop_kind`, `brief`, `digest`, `digest_abstain`, and the fields of `priority interpret`.
- Order of calls: the digest brief shrinks on the digest model, `DigestRun` runs (up to 3 attempts), the digest is
  stored under the session id, the interpreter brief is built with the new digest as `CURRENT RUN` and with no
  shrink model, and the Interpreter makes one call.
- An over-budget interpreter brief gives the abstain `brief_too_large`, with no Interpreter call.
- A digest that fails leaves the Reading with `digest_abstain`. The interpreter brief then carries the stored digest
  as `PREVIOUS RUN`, or no digest. `brief` names which: `digest-current`, `digest-previous`, or `no-digest`.
- `score_holds` is present and false. No program-scores file exists in this slice, and a run with no program of
  a known hash never holds (slice 8 sets it for the saved D1 program).

1. The shape of the Reading, for each dialect
2. The order of the calls
3. The shrink rule and the abstain
4. A digest that fails
5. The digest store
6. The arguments: program, open question, stop
"""
from __future__ import annotations

import inspect
import json
import shutil
from pathlib import Path

import pytest

from brief_support import FIXTURES, filler, require
from digest_support import ONE_SHRINK, THREE_SHRINKS, over_budget
from pi_session_support import (OMP_FIXTURES, PI_FIXTURES, assistant, call_block, session_line, tool_result, user,
                                write_session)
from read_support import (DIGEST, DONE, PROPOSAL, READING_KEYS, SAVED, Rig, digest_reply, no_live_call,  # noqa: F401
                          propose, read, read_calls, read_module, rows, sent, short_reply, step, stored_digest,
                          two_stops, write_program)

CLAUDE = FIXTURES / "waiting-question.jsonl"
PI = PI_FIXTURES / "branched-session.jsonl"
OMP = OMP_FIXTURES / "session.jsonl"
PI_ID, OMP_ID = "pi-branched-0001", "0b1c2d3e-aaaa-7bbb-8ccc-000000000001"

# (file, host, dialect, session id, leaf id)
FILES = [(CLAUDE, "claude-code", "claude-code", "waiting-question", None),
         (PI, "pi", "pi", PI_ID, "e18"),
         (OMP, "omp", "pi", OMP_ID, "m16")]


def pi_over_budget(path: Path, sizes) -> Path:
    """A Pi session with one tool exchange for each size, then three small ones, in one stop."""
    lines = [session_line("pi-over-budget"), user("u1", None, "Check the logs.")]
    parent = "u1"
    for index, size in enumerate([*sizes, 100, 100, 100]):
        call, result = f"a{index}", f"r{index}"
        lines.append(assistant(call, parent, call_block(f"t{index}", "bash", {"command": f"cat log{index}"})))
        lines.append(tool_result(result, call, f"t{index}", "bash", filler(size, f"pz{index}")))
        parent = result
    lines.append(assistant("final", parent, {"type": "text", "text": "The logs are checked."}))
    return write_session(path, *lines)


# ---- 1. The shape of the Reading ----------------------------------------------

def test_the_module_and_function_exist_with_the_five_parameters_and_no_dialect_parameter():
    function = read_module().read_session
    assert list(inspect.signature(function).parameters) == ["session_file", "program", "log_dir", "open_question",
                                                            "stop"]


@pytest.mark.parametrize("path, host, dialect, session_id, leaf_id", FILES)
def test_a_session_file_gives_one_reading_with_every_field(monkeypatch, path, host, dialect, session_id, leaf_id):
    reading = read(monkeypatch, Rig(), path)
    assert READING_KEYS <= set(reading), f"the Reading lacks {sorted(READING_KEYS - set(reading))}"
    assert (reading["host"], reading["dialect"]) == (host, dialect)
    assert (reading["session_id"], reading["leaf_id"]) == (session_id, leaf_id)
    assert reading["stop_kind"] == "turn_end"


@pytest.mark.parametrize("path, host, dialect, session_id, leaf_id", FILES)
def test_the_reading_holds_the_interpreter_fields_and_the_digest(monkeypatch, path, host, dialect, session_id, leaf_id):
    reading = read(monkeypatch, Rig(), path)
    assert reading["abstain"] is None
    assert (reading["status"], reading["needs_human"], reading["priority"]) == ("waiting_answer", True, "P1")
    assert [item["kind"] for item in reading["steps"]] == ["reply"]
    assert reading["steps"][0]["session_id"] == session_id, "the step names the session by the transcript session id"
    assert reading["steps"][0]["author"] == "interpreter"
    assert (reading["digest"] or {}).get("ran") == DIGEST["ran"]
    assert reading["digest_abstain"] is None
    assert reading["brief"] == "digest-current"


@pytest.mark.parametrize("path", [FILES[0][0], FILES[1][0], FILES[2][0]], ids=["claude-code", "pi", "omp"])
def test_score_holds_is_present_and_false_with_no_program_scores(monkeypatch, path):
    reading = read(monkeypatch, Rig(), path)
    assert reading.get("score_holds") is False, f"score_holds is {reading.get('score_holds', 'missing')!r}"


def test_score_holds_stays_false_for_a_program_of_an_unknown_hash(monkeypatch, tmp_path):
    program = write_program(tmp_path / "saved.json")
    reading = read(monkeypatch, Rig(), CLAUDE, program=program)
    assert reading.get("score_holds") is False, f"score_holds is {reading.get('score_holds', 'missing')!r}"


def test_the_dialect_comes_from_the_header_and_not_from_the_file_name(monkeypatch, tmp_path):
    odd = tmp_path / "notes.txt"
    shutil.copy(OMP, odd)
    reading = read(monkeypatch, Rig(), odd)
    assert (reading["host"], reading["dialect"], reading["session_id"]) == ("omp", "pi", OMP_ID)
    named_like_pi = tmp_path / "pi-session.jsonl"
    shutil.copy(CLAUDE, named_like_pi)
    reading = read(monkeypatch, Rig(), named_like_pi)
    assert (reading["host"], reading["dialect"]) == ("claude-code", "claude-code")


def test_the_reading_is_one_json_value(monkeypatch):
    reading = read(monkeypatch, Rig(), PI)
    assert json.loads(json.dumps(reading)) == reading


# ---- 2. The order of the calls -------------------------------------------------

def test_the_digest_model_is_called_once_and_then_the_interpreter_model_once(monkeypatch):
    rig = Rig()
    read(monkeypatch, rig, CLAUDE)
    assert rig.order == ["digest-lm", "interpreter-lm"], f"the calls ran in the order {rig.order}"
    assert len(rig.digest.history) == 1 and len(rig.interpreter.history) == 1


def test_the_call_store_holds_the_digest_row_then_the_propose_row_of_the_same_session(monkeypatch, tmp_path):
    read(monkeypatch, Rig(), PI, log_dir=tmp_path)
    found = read_calls(tmp_path)
    assert [row["stage"] for row in found] == ["digest", "propose"]
    assert {row["session_id"] for row in found} == {PI_ID}


def test_the_interpreter_reads_the_new_digest_as_the_current_run(monkeypatch, tmp_path):
    read(monkeypatch, Rig(), CLAUDE, log_dir=tmp_path)
    to_interpreter = sent(tmp_path, "propose")
    assert "CURRENT RUN:" in to_interpreter and "PREVIOUS RUN:" not in to_interpreter
    assert DIGEST["ran"] in to_interpreter
    assert "CURRENT RUN:" not in sent(tmp_path, "digest"), "the digest model must not read a digest of its own run"


def test_the_digest_model_gets_the_stored_digest_of_the_run_before_as_previous_run(monkeypatch, tmp_path):
    stored_digest(tmp_path, "waiting-question").parent.mkdir(parents=True)
    stored_digest(tmp_path, "waiting-question").write_text(
        json.dumps({**DIGEST, "ran": "EARLIER-RUN-MARKER the first run."}))
    read(monkeypatch, Rig(digest=[digest_reply(ran="LATER-RUN-MARKER the second run.")]), CLAUDE, log_dir=tmp_path)
    to_digest, to_interpreter = sent(tmp_path, "digest"), sent(tmp_path, "propose")
    assert "PREVIOUS RUN:" in to_digest and "EARLIER-RUN-MARKER" in to_digest
    assert "CURRENT RUN:" in to_interpreter and "LATER-RUN-MARKER" in to_interpreter
    assert "EARLIER-RUN-MARKER" not in to_interpreter, "the new digest replaces the old one in the interpreter brief"


def test_a_digest_model_that_fails_twice_is_tried_a_third_time(monkeypatch):
    rig = Rig(digest_fails=2)
    reading = read(monkeypatch, rig, CLAUDE)
    assert rig.order == ["digest-lm"] * 3 + ["interpreter-lm"], f"the calls ran in the order {rig.order}"
    assert (reading["digest"] or {}).get("ran") == DIGEST["ran"]
    assert reading["brief"] == "digest-current"


def test_a_brief_that_is_an_abstain_never_reaches_a_model(monkeypatch):
    rig = Rig()
    reading = read(monkeypatch, rig, FIXTURES / "brief-only-synthetic.jsonl")
    assert rig.silent, f"a model was called: {rig.order}"
    assert (reading["abstain"] or {}).get("reason") == "no_agent_reply"
    assert reading["status"] is None and reading["steps"] == []
    assert READING_KEYS <= set(reading) and reading["score_holds"] is False


def test_a_stop_number_out_of_range_is_an_abstain_with_no_model_call(monkeypatch):
    rig = Rig()
    reading = read(monkeypatch, rig, CLAUDE, stop=9)
    assert rig.silent, f"a model was called: {rig.order}"
    assert (reading["abstain"] or {}).get("reason") == "no_agent_reply"


# ---- 3. The shrink rule and the abstain -----------------------------------------

def test_only_the_digest_brief_shrinks_and_an_over_budget_interpreter_brief_is_an_abstain(monkeypatch, tmp_path):
    session = over_budget(tmp_path, ONE_SHRINK, name="run.jsonl")
    log_dir = tmp_path / "logs"
    rig = Rig(digest=[short_reply("tiny"), digest_reply()])
    reading = read(monkeypatch, rig, session, log_dir=log_dir)
    assert rig.order == ["digest-lm", "digest-lm"], f"the calls ran in the order {rig.order}"
    assert [row["stage"] for row in read_calls(log_dir)] == ["shrink", "digest"]
    assert rig.interpreter.history == [], "the Interpreter was called with a brief over the budget"
    assert (reading["abstain"] or {}).get("reason") == "brief_too_large", f"abstain: {reading['abstain']}"
    assert reading["status"] is None and reading["steps"] == []
    assert (reading["digest"] or {}).get("ran") == DIGEST["ran"], "the digest of the shrunk brief is in the Reading"


def test_the_digest_is_stored_even_when_the_interpreter_brief_is_over_budget(monkeypatch, tmp_path):
    session = over_budget(tmp_path, ONE_SHRINK, name="run.jsonl")
    log_dir = tmp_path / "logs"
    read(monkeypatch, Rig(digest=[short_reply("tiny"), digest_reply()]), session, log_dir=log_dir)
    assert stored_digest(log_dir, "run").is_file()


def test_the_digest_brief_shrinks_one_older_item_at_a_time_until_it_fits(monkeypatch, tmp_path):
    session = over_budget(tmp_path, THREE_SHRINKS, name="run.jsonl")
    log_dir = tmp_path / "logs"
    shorts = [short_reply(f"tiny{i}") for i in range(3)]
    rig = Rig(digest=[*shorts, digest_reply()])
    reading = read(monkeypatch, rig, session, log_dir=log_dir)
    assert [row["stage"] for row in read_calls(log_dir)] == ["shrink"] * 3 + ["digest"]
    assert rig.interpreter.history == []
    assert (reading["abstain"] or {}).get("reason") == "brief_too_large"


def test_a_pi_session_over_budget_follows_the_same_rule(monkeypatch, tmp_path):
    session = pi_over_budget(tmp_path / "big.jsonl", ONE_SHRINK)
    log_dir = tmp_path / "logs"
    rig = Rig(digest=[short_reply("tiny"), digest_reply()])
    reading = read(monkeypatch, rig, session, log_dir=log_dir)
    assert (reading["host"], reading["dialect"], reading["session_id"]) == ("pi", "pi", "pi-over-budget")
    assert [row["stage"] for row in read_calls(log_dir)] == ["shrink", "digest"]
    assert rig.interpreter.history == []
    assert (reading["abstain"] or {}).get("reason") == "brief_too_large"


def test_a_brief_under_the_budget_makes_no_shrink_call(monkeypatch, tmp_path):
    read(monkeypatch, Rig(), CLAUDE, log_dir=tmp_path)
    assert rows(tmp_path, "shrink") == []


# ---- 4. A digest that fails -----------------------------------------------------

def test_a_failed_digest_gives_digest_abstain_and_the_interpreter_still_runs_without_a_digest(monkeypatch, tmp_path):
    rig = Rig(digest_fails=99)
    reading = read(monkeypatch, rig, CLAUDE, log_dir=tmp_path)
    assert rig.order == ["digest-lm"] * 3 + ["interpreter-lm"], f"the calls ran in the order {rig.order}"
    assert reading["digest"] is None
    assert (reading["digest_abstain"] or {}).get("reason") == "model_error", f"digest_abstain: {reading['digest_abstain']}"
    assert reading["brief"] == "no-digest"
    assert reading["abstain"] is None and reading["status"] == "waiting_answer"
    to_interpreter = sent(tmp_path, "propose")
    assert "CURRENT RUN:" not in to_interpreter and "PREVIOUS RUN:" not in to_interpreter
    assert not stored_digest(tmp_path, "waiting-question").exists(), "a failed digest stores nothing"


def test_a_failed_digest_leaves_the_stored_digest_as_the_previous_run_of_the_interpreter_brief(monkeypatch, tmp_path):
    path = stored_digest(tmp_path, "waiting-question")
    path.parent.mkdir(parents=True)
    path.write_text(json.dumps({**DIGEST, "ran": "EARLIER-RUN-MARKER the first run."}))
    before = path.read_text()
    reading = read(monkeypatch, Rig(digest_fails=99), CLAUDE, log_dir=tmp_path)
    assert reading["brief"] == "digest-previous"
    assert reading["digest"] is None
    to_interpreter = sent(tmp_path, "propose")
    assert "PREVIOUS RUN:" in to_interpreter and "EARLIER-RUN-MARKER" in to_interpreter
    assert "CURRENT RUN:" not in to_interpreter
    assert path.read_text() == before, "a failed digest leaves the stored digest as it was"


def test_a_digest_reply_that_does_not_validate_is_an_invalid_output_abstain(monkeypatch):
    rig = Rig(digest=[{"digest": "this is not a run digest"}] * 3)
    reading = read(monkeypatch, rig, CLAUDE)
    assert (reading["digest_abstain"] or {}).get("reason") == "invalid_output", f"digest_abstain: {reading['digest_abstain']}"
    assert reading["digest"] is None and reading["brief"] == "no-digest"
    assert rig.order.count("interpreter-lm") == 1


# ---- 5. The digest store ----------------------------------------------------------

@pytest.mark.parametrize("path, session_id", [(CLAUDE, "waiting-question"), (PI, PI_ID), (OMP, OMP_ID)],
                         ids=["claude-code", "pi", "omp"])
def test_the_digest_is_stored_under_the_session_id_and_not_under_the_file_stem(monkeypatch, tmp_path, path, session_id):
    read(monkeypatch, Rig(), path, log_dir=tmp_path)
    saved = stored_digest(tmp_path, session_id)
    assert saved.is_file(), f"no stored digest at {saved}"
    assert json.loads(saved.read_text())["ran"] == DIGEST["ran"]
    assert sorted(p.name for p in (tmp_path / "digests").iterdir()) == [f"{session_id}.json"]


def test_with_no_log_dir_nothing_is_stored_and_the_reading_still_holds_the_digest(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    reading = read(monkeypatch, Rig(), CLAUDE)
    assert (reading["digest"] or {}).get("ran") == DIGEST["ran"]
    assert list(tmp_path.iterdir()) == [], "a run with no log folder wrote a file"


# ---- 6. The arguments ---------------------------------------------------------------

def test_the_stop_argument_picks_the_stop_for_both_briefs(monkeypatch, tmp_path):
    session = two_stops(tmp_path / "two.jsonl")
    log_dir = tmp_path / "logs"
    read(monkeypatch, Rig(), session, log_dir=log_dir, stop=1)
    for stage in ("digest", "propose"):
        text = sent(log_dir, stage)
        assert "FIRSTREPLY" in text and "SECONDREPLY" not in text, f"the {stage} brief is not the brief of stop 1"


def test_the_last_stop_is_the_default(monkeypatch, tmp_path):
    session = two_stops(tmp_path / "two.jsonl")
    log_dir = tmp_path / "logs"
    read(monkeypatch, Rig(), session, log_dir=log_dir)
    assert "SECONDREPLY" in sent(log_dir, "propose")


def test_the_saved_program_is_loaded_before_the_one_interpreter_call(monkeypatch, tmp_path):
    program = write_program(tmp_path / "saved.json")
    rig = Rig()
    read(monkeypatch, rig, CLAUDE, program=program)
    assert SAVED in json.dumps(rig.interpreter.history, default=str), "the Interpreter did not get the saved instruction"
    assert SAVED not in json.dumps(rig.digest.history, default=str), "the digest model got the interpreter program"


def test_without_a_program_the_saved_instruction_is_not_used(monkeypatch, tmp_path):
    write_program(tmp_path / "saved.json")
    rig = Rig()
    read(monkeypatch, rig, CLAUDE)
    assert SAVED not in json.dumps(rig.interpreter.history, default=str)


def test_an_open_question_file_makes_a_question_stop(monkeypatch, tmp_path):
    questions = tmp_path / "question.json"
    questions.write_text(json.dumps([{"question": "Which retry style should the helper use?",
                                      "options": [{"label": "Use a fixed delay"}, {"label": "Use backoff"}]}]))
    log_dir = tmp_path / "logs"
    reading = read(monkeypatch, Rig(), CLAUDE, log_dir=log_dir, open_question=questions)
    assert reading["stop_kind"] == "question"
    to_interpreter = sent(log_dir, "propose")
    assert "OPEN QUESTION:" in to_interpreter and "Which retry style should the helper use?" in to_interpreter
    assert "- Use backoff" in to_interpreter


def test_a_reading_with_no_question_file_is_a_turn_end_with_no_open_question_section(monkeypatch, tmp_path):
    reading = read(monkeypatch, Rig(), CLAUDE, log_dir=tmp_path)
    assert reading["stop_kind"] == "turn_end"
    assert "OPEN QUESTION:" not in sent(tmp_path, "propose")


def test_the_digest_model_and_the_interpreter_model_are_the_two_factories_of_the_interpreter_module():
    api = require("priority.interpreter")
    assert callable(api.digest_lm) and callable(api.interpreter_lm)
    assert api.digest_lm is not api.interpreter_lm
