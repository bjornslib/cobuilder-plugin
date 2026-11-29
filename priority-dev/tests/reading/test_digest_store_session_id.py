"""Slice 6, E2: the digest store keys on the session id of the transcript, not on the file stem.

Contract, per `epic-E2-design.md` (slice 6, step 5) and `03-program-design.md`:

- `priority digest` and `priority interpret` pass `transcript.session_id` to `save_digest` and `load_digest`.
  For a Pi or OMP file that is the `id` of the `type: "session"` line.
- Two files with the same stem and different session ids store two digests, and the next brief of each file
  loads its own digest.
- Two files of one session id (different stems) share one digest.
- An OMP file keys on the `session` line, not on its leading `title` line.
"""
from __future__ import annotations

import json

import pytest

from brief_support import require
from digest_support import digest_api, digest_reply, dummy, interpreter_api, make_digest, no_live_call  # noqa: F401
from interpret_support import DONE
from pi_session_support import OMP_FIXTURES, assistant, session_line, text_block, user, write_session

OMP = OMP_FIXTURES / "session.jsonl"
OMP_ID = "0b1c2d3e-aaaa-7bbb-8ccc-000000000001"


def pi_file(path, session_id: str):
    return write_session(path, session_line(session_id), user("e1", None, "Do the thing."),
                         assistant("e2", "e1", text_block("The thing is done.")))


def run_cli(monkeypatch, capsys, command, lm, transcript, *args):
    """Run `priority <command>` with the model patched in. Any error of the run is an assertion failure."""
    interpreter = interpreter_api()
    cli = require("priority.cli")
    monkeypatch.setattr(interpreter, "interpreter_lm", lambda *a, **k: lm)
    monkeypatch.setattr(cli, "interpreter_lm", lambda *a, **k: lm, raising=False)
    monkeypatch.setattr(interpreter, "digest_lm", lambda *a, **k: lm)
    monkeypatch.setattr(cli, "digest_lm", lambda *a, **k: lm, raising=False)
    try:
        code = cli.main([command, str(transcript), *args])
    except SystemExit as exc:
        code = exc.code
    except Exception as exc:  # noqa: BLE001 (the red state raises SessionFileError)
        raise AssertionError(f"priority {command} cannot read {transcript}: {type(exc).__name__}: {exc}") from exc
    return code, capsys.readouterr().out


def spy_on_build_brief(monkeypatch) -> list:
    cli = require("priority.cli")
    real = cli.build_brief
    briefs = []

    def recording(*args, **kwargs):
        brief = real(*args, **kwargs)
        briefs.append(brief)
        return brief

    monkeypatch.setattr(cli, "build_brief", recording)
    return briefs


def stored(log_dir, session_id: str):
    return log_dir / "digests" / f"{session_id}.json"


def stored_result(log_dir, session_id: str) -> str:
    path = stored(log_dir, session_id)
    assert path.is_file(), f"no digest was stored at {path}"
    return digest_api().RunDigest.model_validate_json(path.read_text()).result


def put(log_dir, session_id: str, result: str):
    path = stored(log_dir, session_id)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(make_digest(result=result).model_dump_json())


# ---- 1. Two files with one stem ---------------------------------------------------

def test_two_files_with_one_stem_and_two_session_ids_store_two_digests(monkeypatch, capsys, tmp_path):
    first = pi_file(tmp_path / "one" / "session.jsonl", "pi-session-aaaa")
    second = pi_file(tmp_path / "two" / "session.jsonl", "pi-session-bbbb")
    log = tmp_path / "log"
    for path, result in ((first, "Digest of the first file."), (second, "Digest of the second file.")):
        code, _ = run_cli(monkeypatch, capsys, "digest", dummy([digest_reply(result=result)]), path,
                          "--log-dir", str(log))
        assert code == 0
    assert stored_result(log, "pi-session-aaaa") == "Digest of the first file."
    assert stored_result(log, "pi-session-bbbb") == "Digest of the second file."
    assert not stored(log, "session").exists(), "the digest was keyed on the file stem"


def test_the_next_brief_of_each_file_loads_its_own_digest(monkeypatch, capsys, tmp_path):
    first = pi_file(tmp_path / "one" / "session.jsonl", "pi-session-aaaa")
    second = pi_file(tmp_path / "two" / "session.jsonl", "pi-session-bbbb")
    log = tmp_path / "log"
    put(log, "pi-session-aaaa", "Digest of the first file.")
    put(log, "pi-session-bbbb", "Digest of the second file.")
    briefs = spy_on_build_brief(monkeypatch)
    for path in (first, second):
        code, out = run_cli(monkeypatch, capsys, "interpret", dummy([DONE]), path, "--log-dir", str(log))
        assert code == 0
        assert json.loads(out).get("abstain") is None
    assert [b.previous.result for b in briefs] == ["Digest of the first file.", "Digest of the second file."]


def test_a_digest_stored_under_the_file_stem_is_not_the_digest_of_the_session(monkeypatch, capsys, tmp_path):
    path = pi_file(tmp_path / "session.jsonl", "pi-session-cccc")
    log = tmp_path / "log"
    put(log, "session", "A digest under the stem.")
    briefs = spy_on_build_brief(monkeypatch)
    code, _ = run_cli(monkeypatch, capsys, "interpret", dummy([DONE]), path, "--log-dir", str(log))
    assert code == 0
    assert len(briefs) == 1 and briefs[0].previous is None


# ---- 2. One session id in two files ---------------------------------------------------

def test_two_files_of_one_session_id_share_one_digest(monkeypatch, capsys, tmp_path):
    first = pi_file(tmp_path / "2026-11-29T06-00-00-000Z_shared.jsonl", "pi-session-dddd")
    second = pi_file(tmp_path / "copy-of-the-session.jsonl", "pi-session-dddd")
    log = tmp_path / "log"
    code, _ = run_cli(monkeypatch, capsys, "digest", dummy([digest_reply(result="Digest of the shared id.")]),
                      first, "--log-dir", str(log))
    assert code == 0
    assert stored_result(log, "pi-session-dddd") == "Digest of the shared id."
    briefs = spy_on_build_brief(monkeypatch)
    code, _ = run_cli(monkeypatch, capsys, "interpret", dummy([DONE]), second, "--log-dir", str(log))
    assert code == 0
    assert briefs[0].previous.result == "Digest of the shared id."


# ---- 3. An OMP file keys on the session line ----------------------------------------------

def test_an_omp_file_stores_its_digest_under_the_id_of_the_session_line(monkeypatch, capsys, tmp_path):
    log = tmp_path / "log"
    code, _ = run_cli(monkeypatch, capsys, "digest", dummy([digest_reply(result="Digest of the OMP file.")]),
                      OMP, "--stop", "1", "--log-dir", str(log))
    assert code == 0
    assert stored_result(log, OMP_ID) == "Digest of the OMP file."
    assert sorted(p.name for p in (log / "digests").iterdir()) == [f"{OMP_ID}.json"]


@pytest.mark.parametrize("command", ["digest", "interpret"])
def test_the_commands_read_a_pi_file_with_no_dialect_flag(monkeypatch, capsys, tmp_path, command):
    path = pi_file(tmp_path / "session.jsonl", "pi-session-eeee")
    lm = dummy([digest_reply()]) if command == "digest" else dummy([DONE])
    code, out = run_cli(monkeypatch, capsys, command, lm, path, "--log-dir", str(tmp_path / "log"))
    assert code == 0
    assert json.loads(out)  # one JSON object
