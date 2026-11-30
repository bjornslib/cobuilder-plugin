"""Whether the score of a saved program holds for the dialect of a session file."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

from priority.transcripts import Dialect

SCORES_PATH = Path(__file__).resolve().parents[3] / "program-scores.json"
MIN_SESSIONS = 5  # the fewest sessions that give an interval of the difference from the baseline


def program_hash(program: Path | None) -> str | None:
    """The sha256 of the program file bytes, or None when there is no program."""
    if program is None:
        return None
    return hashlib.sha256(program.read_bytes()).hexdigest()


def score_holds(program_hash: str | None, dialect: Dialect, scores_path: Path = SCORES_PATH) -> bool:
    """True when the scores file shows that the program scores at least the baseline on the dialect."""
    if program_hash is None or not scores_path.is_file():
        return False
    data = json.loads(scores_path.read_text(encoding="utf-8"))
    entry = data.get("programs", {}).get(program_hash, {}).get("dialects", {}).get(dialect)
    if entry is None:
        return False
    if entry.get("baseline") is True:
        return True
    interval = entry.get("diff_interval")
    if entry.get("sessions", 0) < MIN_SESSIONS or interval is None:
        return False
    return interval[1] >= 0
