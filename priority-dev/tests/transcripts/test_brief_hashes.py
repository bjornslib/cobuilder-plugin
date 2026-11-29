"""Slice 5, E2: every scored brief stays byte-identical through the transcript.

The two snapshot files were taken from the code at the slice base, before any E2 code existed:

- `brief-hashes-56.json`: the 56 holdout stops of `fixtures/real/manifest-all.json`
  (24 sessions), the set behind the 0.654 score.
- `brief-hashes-committed.json`: every stop of each committed `fixtures/made-up/*.jsonl`
  file and `fixtures/run-3.jsonl`.

Each brief is built as `evaluation/score_split.py` builds it: no previous digest and no
shrink model. Each value is the sha256 of the brief text in UTF-8. A test skips when
`fixtures/real/` is gone from this machine.
"""
from __future__ import annotations

import hashlib
import json
import re
import subprocess
from pathlib import Path

import pytest

from brief_support import PRIORITY_DEV, brief_api, require

SNAPSHOTS = Path(__file__).parent / "snapshots"
HASHES_56 = json.loads((SNAPSHOTS / "brief-hashes-56.json").read_text())
HASHES_COMMITTED = json.loads((SNAPSHOTS / "brief-hashes-committed.json").read_text())

SLICE_BASE = "16c1f8783e4bc6e74f57245670738b3e276d3212"
REAL = PRIORITY_DEV / "fixtures" / "real"
MADE_UP = PRIORITY_DEV / "fixtures" / "made-up"
RUN_3 = PRIORITY_DEV / "fixtures" / "run-3.jsonl"

COMMITTED_STEMS = sorted({key.split(":")[0] for key in HASHES_COMMITTED["stops"]})


def read_transcript(path: Path):
    return require("priority.transcripts").read_transcript(path)


def brief_text(path: Path, stop: int) -> str:
    transcript = read_transcript(path)
    brief = brief_api().build_brief(transcript, stop=stop)
    assert isinstance(brief, brief_api().StopBrief), f"stop {stop} of {path.name} gave {brief!r}"
    return brief.for_model()


def digest(path: Path, stop: int) -> str:
    return hashlib.sha256(brief_text(path, stop).encode()).hexdigest()


def committed_path(stem: str) -> Path:
    return RUN_3 if stem == "run-3" else MADE_UP / f"{stem}.jsonl"


# ---- 1. The committed fixtures ---------------------------------------------

@pytest.mark.parametrize("stem", COMMITTED_STEMS)
def test_committed_briefs_are_byte_identical(stem):
    path = committed_path(stem)
    assert path.is_file(), f"no fixture at {path}"
    assert read_transcript(path).session_id == stem

    expected = {key: value for key, value in HASHES_COMMITTED["stops"].items()
                if key.split(":")[0] == stem}
    assert expected, f"the snapshot holds no stop for {stem}"
    for key, value in sorted(expected.items()):
        assert digest(path, int(key.split(":")[1])) == value, key


# ---- 2. The 56 scored stops ------------------------------------------------

@pytest.mark.parametrize("key", sorted(HASHES_56["stops"]))
def test_scored_briefs_are_byte_identical(key):
    session, stop = key.split(":")
    path = REAL / f"{session}.jsonl"
    if not path.is_file():
        pytest.skip("fixtures/real is not on this machine")
    assert digest(path, int(stop)) == HASHES_56["stops"][key], key


# ---- 3. The baseline itself ------------------------------------------------

def test_the_baseline_holds_56_stops_in_24_sessions():
    assert len(HASHES_56["stops"]) == 56
    assert len({key.split(":")[0] for key in HASHES_56["stops"]}) == 24


def test_the_baseline_was_taken_at_the_slice_base_commit():
    taken_at = HASHES_56["taken_at"]
    assert HASHES_COMMITTED["taken_at"] == taken_at
    assert re.fullmatch(r"[0-9a-f]{40}", taken_at), taken_at
    assert taken_at == SLICE_BASE, "the hashes were taken after the move, so they prove nothing"
    result = subprocess.run(["git", "merge-base", "--is-ancestor", taken_at, "HEAD"],
                            cwd=PRIORITY_DEV, capture_output=True)
    assert result.returncode == 0, f"{taken_at} is not an ancestor of HEAD"
