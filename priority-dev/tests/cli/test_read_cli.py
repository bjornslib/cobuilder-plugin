"""Slice 7, E3: `priority read SESSION_FILE [--program FILE] [--log-dir DIR] [--open-question FILE] [--stop N]`.

Contract, per `03-program-design.md` (E3, "Types & signatures"):

- The command prints the Reading as one JSON object on stdout and exits 0. An abstain also exits 0.
- It has no dialect flag: the header of the session file names the dialect and the host.
- A missing file, a bad session file, a bad program, or a bad question file ends with exit 1 and one line on
  stderr, before any model call. Nothing goes to stdout.
- `brief`, `digest`, and `interpret` keep their flags.

No test here makes a live model call: `read_support.install` puts two scripted models in place of the factories.
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

import pytest

from brief_support import FIXTURES, require
from digest_support import ONE_SHRINK, over_budget
from pi_session_support import OMP_FIXTURES, PI_FIXTURES, session_line, write_session
from read_support import (DIGEST, READING_KEYS, SAVED, Rig, digest_reply, error_lines, install,  # noqa: F401
                          no_live_call, read_calls, run_cli, stored_digest, two_stops, write_program)

CLAUDE = FIXTURES / "waiting-question.jsonl"
PI = PI_FIXTURES / "branched-session.jsonl"
OMP = OMP_FIXTURES / "session.jsonl"

# (file, host, dialect, session id, leaf id)
FILES = [(CLAUDE, "claude-code", "claude-code", "waiting-question", None),
         (PI, "pi", "pi", "pi-branched-0001", "e18"),
         (OMP, "omp", "pi", "0b1c2d3e-aaaa-7bbb-8ccc-000000000001", "m16")]

BAD_QUESTION_FILES = {
    "not-json": '[{"question": ',
    "not-a-list": json.dumps({"question": "Which retry style?", "options": [{"label": "fixed"}]}),
    "empty-list": "[]",
    "no-options": json.dumps([{"question": "Which retry style?"}]),
}


def one_reading(out: str) -> dict:
    """The one JSON value that the command printed."""
    return json.loads(out)


def bad_session_files(tmp_path: Path) -> dict[str, Path]:
    empty = tmp_path / "empty.jsonl"
    empty.write_text("")
    garbage = tmp_path / "garbage.jsonl"
    garbage.write_text("this is not a session\nneither is this\n")
    title_only = write_session(tmp_path / "title-only.jsonl", {"type": "title", "title": "Fix the form"})
    folder = tmp_path / "a-folder"
    folder.mkdir()
    return {"missing": tmp_path / "nothing-here.jsonl", "empty": empty, "no-json": garbage,
            "title-only": title_only, "folder": folder}


def assert_refused(code, out, err, rig, why: str) -> None:
    assert code == 1, f"{why}: exit code is {code!r}, want 1 (stderr {err!r})"
    assert out == "", f"{why}: the command printed to stdout: {out!r}"
    lines = error_lines(err)
    assert len(lines) == 1, f"{why}: stderr has {len(lines)} lines, want one: {err!r}"
    assert rig.silent, f"{why}: a model was called: {rig.order}"


# ---- 1. A reading ---------------------------------------------------------------

@pytest.mark.parametrize("path, host, dialect, session_id, leaf_id", FILES, ids=["claude-code", "pi", "omp"])
def test_read_prints_one_reading_as_json_and_exits_0(monkeypatch, capsys, path, host, dialect, session_id, leaf_id):
    code, out, err = run_cli(monkeypatch, capsys, Rig(), str(path))
    assert code == 0, f"exit code is {code!r}, stderr {err!r}"
    reading = one_reading(out)
    assert READING_KEYS <= set(reading), f"the command printed {sorted(reading)}"
    assert (reading["host"], reading["dialect"]) == (host, dialect)
    assert (reading["session_id"], reading["leaf_id"]) == (session_id, leaf_id)
    assert reading["score_holds"] is False
    assert reading["abstain"] is None and [item["kind"] for item in reading["steps"]] == ["reply"]
    assert reading["digest"]["ran"] == DIGEST["ran"]


def test_read_runs_with_no_dialect_flag_on_a_file_with_an_odd_name(monkeypatch, capsys, tmp_path):
    odd = tmp_path / "session.txt"
    odd.write_bytes(OMP.read_bytes())
    code, out, err = run_cli(monkeypatch, capsys, Rig(), str(odd))
    assert code == 0, f"exit code is {code!r}, stderr {err!r}"
    reading = one_reading(out)
    assert (reading["host"], reading["dialect"]) == ("omp", "pi")


@pytest.mark.parametrize("flag", ["--dialect", "--host"])
def test_read_has_no_dialect_or_host_flag(monkeypatch, capsys, flag):
    code, _, err = run_cli(monkeypatch, capsys, Rig(), str(PI))
    assert code == 0, f"`priority read FILE` exits {code!r}, stderr {err!r}"
    rig = Rig()
    code, out, err = run_cli(monkeypatch, capsys, rig, str(PI), flag, "pi")
    assert code == 2, f"exit code is {code!r}: argparse must refuse the unknown {flag} flag"
    assert out == "" and rig.silent


def test_read_help_lists_the_four_options(monkeypatch, capsys):
    code, out, err = run_cli(monkeypatch, capsys, Rig(), "--help")
    assert code == 0, f"exit code is {code!r}, stderr {err!r}"
    for flag in ("--program", "--log-dir", "--open-question", "--stop"):
        assert flag in out, f"`priority read --help` does not list {flag}"
    assert "--dialect" not in out


def test_the_top_level_help_lists_read(capsys):
    cli = require("priority.cli")
    try:
        cli.main(["--help"])
    except SystemExit:
        pass
    assert re.search(r"\bread\b", capsys.readouterr().out), "`priority --help` does not list the read command"


# ---- 2. An abstain ----------------------------------------------------------------

def test_an_abstain_reading_exits_0_with_no_model_call(monkeypatch, capsys):
    rig = Rig()
    code, out, err = run_cli(monkeypatch, capsys, rig, str(FIXTURES / "brief-only-synthetic.jsonl"))
    assert code == 0, f"exit code is {code!r}, stderr {err!r}"
    reading = one_reading(out)
    assert reading["abstain"]["reason"] == "no_agent_reply"
    assert READING_KEYS <= set(reading) and rig.silent


def test_a_run_over_the_budget_exits_0_with_a_digest_and_an_assessment(monkeypatch, capsys, tmp_path):
    session = over_budget(tmp_path, ONE_SHRINK, name="run.jsonl")
    rig = Rig(digest=[digest_reply()] * 30)
    code, out, err = run_cli(monkeypatch, capsys, rig, str(session), "--log-dir", str(tmp_path / "logs"))
    assert code == 0, f"exit code is {code!r}, stderr {err!r}"
    reading = one_reading(out)
    assert reading["abstain"] is None, f"abstain: {reading['abstain']}"
    assert reading["brief"] == "digest-current" and reading["digest"]["ran"] == DIGEST["ran"]
    assert reading["status"] == "waiting_answer" and reading["steps"]
    assert len(rig.interpreter.history) == 1


# ---- 3. The options reach the reading ----------------------------------------------

def test_the_four_options_reach_the_reading(monkeypatch, capsys, tmp_path):
    session = two_stops(tmp_path / "two.jsonl")
    program = write_program(tmp_path / "saved.json")
    questions = tmp_path / "question.json"
    questions.write_text(json.dumps([{"question": "Which retry style should the helper use?",
                                      "options": [{"label": "Use a fixed delay"}, {"label": "Use backoff"}]}]))
    log_dir = tmp_path / "logs"
    rig = Rig()
    code, out, err = run_cli(monkeypatch, capsys, rig, str(session), "--stop", "1", "--log-dir", str(log_dir),
                             "--program", str(program), "--open-question", str(questions))
    assert code == 0, f"exit code is {code!r}, stderr {err!r}"
    reading = one_reading(out)
    assert reading["stop_kind"] == "question"
    assert stored_digest(log_dir, "two").is_file(), "--log-dir did not hold the digest"
    sent_texts = [row["rendered_input"] for row in read_calls(log_dir)]
    assert len(sent_texts) == 2 and all("FIRSTREPLY" in text and "SECONDREPLY" not in text for text in sent_texts), \
        "--stop 1 did not pick stop 1 for both briefs"
    assert SAVED in json.dumps(rig.interpreter.history, default=str), "--program was not loaded"
    assert "Which retry style should the helper use?" in sent_texts[1]


def test_the_last_stop_and_a_turn_end_are_the_defaults(monkeypatch, capsys, tmp_path):
    session = two_stops(tmp_path / "two.jsonl")
    log_dir = tmp_path / "logs"
    code, out, err = run_cli(monkeypatch, capsys, Rig(), str(session), "--log-dir", str(log_dir))
    assert code == 0, f"exit code is {code!r}, stderr {err!r}"
    assert one_reading(out)["stop_kind"] == "turn_end"
    assert all("SECONDREPLY" in row["rendered_input"] for row in read_calls(log_dir))


def test_a_stop_number_out_of_range_exits_0_with_an_abstain(monkeypatch, capsys):
    rig = Rig()
    code, out, err = run_cli(monkeypatch, capsys, rig, str(CLAUDE), "--stop", "9")
    assert code == 0, f"exit code is {code!r}, stderr {err!r}"
    assert one_reading(out)["abstain"]["reason"] == "no_agent_reply" and rig.silent


# ---- 4. A bad input ends with one line and no model call ----------------------------

@pytest.mark.parametrize("name", ["missing", "empty", "no-json", "title-only", "folder"])
def test_a_bad_session_file_exits_1_with_one_line_before_any_model_call(name, monkeypatch, capsys, tmp_path):
    rig = Rig()
    path = bad_session_files(tmp_path)[name]
    code, out, err = run_cli(monkeypatch, capsys, rig, str(path))
    assert_refused(code, out, err, rig, f"a {name} session file")


def test_a_pi_header_with_no_message_is_not_a_bad_file(monkeypatch, capsys, tmp_path):
    """A Pi file with only its session line has no stop. It is an abstain, never an exit 1."""
    path = write_session(tmp_path / "header-only.jsonl", session_line("pi-header-only"))
    rig = Rig()
    code, out, err = run_cli(monkeypatch, capsys, rig, str(path))
    assert code == 0, f"exit code is {code!r}, stderr {err!r}"
    assert one_reading(out)["abstain"]["reason"] == "no_agent_reply" and rig.silent


def test_a_missing_program_exits_1_with_one_line_before_any_model_call(monkeypatch, capsys, tmp_path):
    rig = Rig()
    code, out, err = run_cli(monkeypatch, capsys, rig, str(CLAUDE), "--program", str(tmp_path / "none.json"))
    assert_refused(code, out, err, rig, "a missing program")


def test_a_program_that_does_not_load_exits_1_with_one_line_before_any_model_call(monkeypatch, capsys, tmp_path):
    corrupt = tmp_path / "corrupt.json"
    corrupt.write_text("{this is not a saved program")
    rig = Rig()
    code, out, err = run_cli(monkeypatch, capsys, rig, str(CLAUDE), "--program", str(corrupt))
    assert_refused(code, out, err, rig, "a corrupt program")


@pytest.mark.parametrize("name", sorted(BAD_QUESTION_FILES))
def test_a_bad_question_file_exits_1_with_one_line_before_any_model_call(name, monkeypatch, capsys, tmp_path):
    path = tmp_path / "q.json"
    path.write_text(BAD_QUESTION_FILES[name])
    rig = Rig()
    code, out, err = run_cli(monkeypatch, capsys, rig, str(CLAUDE), "--open-question", str(path))
    assert_refused(code, out, err, rig, f"a {name} question file")


def test_a_missing_question_file_exits_1_with_one_line_before_any_model_call(monkeypatch, capsys, tmp_path):
    rig = Rig()
    code, out, err = run_cli(monkeypatch, capsys, rig, str(CLAUDE), "--open-question", str(tmp_path / "none.json"))
    assert_refused(code, out, err, rig, "a missing question file")


def test_a_bad_input_stores_nothing(monkeypatch, capsys, tmp_path):
    log_dir = tmp_path / "logs"
    code, out, err = run_cli(monkeypatch, capsys, Rig(), str(tmp_path / "none.jsonl"), "--log-dir", str(log_dir))
    assert code == 1
    assert not log_dir.exists() or list(log_dir.rglob("*")) == [], "a refused run wrote to the log folder"


def test_the_command_in_a_new_process_exits_1_with_one_line_for_a_missing_file(tmp_path):
    """The real entry point, with no scripted model: a missing file stops before any model or key is reached."""
    done = subprocess.run([sys.executable, "-m", "priority.cli", "read", str(tmp_path / "none.jsonl")],
                          capture_output=True, text=True, cwd=tmp_path, timeout=120,
                          env={"PATH": "/usr/bin:/bin"})
    assert done.returncode == 1, f"exit code is {done.returncode}, stderr {done.stderr!r}"
    assert done.stdout == ""
    assert len(error_lines(done.stderr)) == 1, f"stderr: {done.stderr!r}"


# ---- 5. The other commands keep their flags -----------------------------------------

def test_digest_and_interpret_keep_their_flags(monkeypatch, capsys, tmp_path):
    session = two_stops(tmp_path / "two.jsonl")
    program = write_program(tmp_path / "saved.json")
    log_dir = tmp_path / "logs"
    rig = Rig()
    install(monkeypatch, rig)
    cli = require("priority.cli")
    assert cli.main(["digest", str(session), "--stop", "1", "--log-dir", str(log_dir)]) == 0
    assert json.loads(capsys.readouterr().out)["ran"] == DIGEST["ran"]
    assert cli.main(["interpret", str(session), "--stop", "1", "--log-dir", str(log_dir), "--program", str(program),
                     "--digest", "current"]) == 0
    assert json.loads(capsys.readouterr().out)["status"] == "waiting_answer"
    assert rig.order == ["digest-lm", "interpreter-lm"]
