"""The fixed rule that picks the long and short stops of the rolling digest probe.

A session file is eligible when it is `<root>/<project>/<session>.jsonl` under one of the three session folders
(so subagent files stay out), its name holds a UUID, and it was last written before CUTOFF. A long stop has a
stop brief (no previous run) over BUDGET_CHARS. The long set holds one seeded-random long stop from each of
LONG_SESSIONS seeded-random sessions that have one. The short set holds one seeded-random stop within the budget
from each of the same sessions that has one, topped up to SHORT_STOPS with one stop from each of other sessions in
seeded order.
"""
from __future__ import annotations

import datetime
import json
import random
import re
from multiprocessing import Pool
from pathlib import Path

from priority.brief.builder import assemble_brief
from priority.brief.find_stop import find_stops
from priority.brief.stop_brief import BUDGET_CHARS
from priority.transcripts import read_with_ids

HOME = Path.home()
ROOTS = {"claude": HOME / ".claude" / "projects", "omp": HOME / ".omp" / "agent" / "sessions",
         "pi": HOME / ".pi" / "agent" / "sessions"}
CUTOFF = datetime.datetime(2026, 12, 29, tzinfo=datetime.timezone.utc).timestamp()
SEED = 5
LONG_SESSIONS = 60
SHORT_STOPS = 60
UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")


def eligible() -> list[tuple[str, str]]:
    return sorted((host, str(path)) for host, root in ROOTS.items() for path in root.glob("*/*.jsonl")
                  if UUID.search(path.stem) and path.stat().st_mtime < CUTOFF)


def _sizes(item: tuple[str, str]) -> dict | None:
    """The brief size of each stop of one session file, or None for a file that does not parse."""
    host, name = item
    try:
        transcript, _ = read_with_ids(Path(name))
        briefs = [assemble_brief(transcript, stop) for stop in range(1, len(find_stops(transcript.records)) + 1)]
    except Exception:  # noqa: BLE001 (a file that is not a session is not eligible)
        return None
    sizes = [len(brief.for_model()) if hasattr(brief, "for_model") else 0 for brief in briefs]
    return {"host": host, "path": name, "session": transcript.session_id, "sizes": sizes}


def _stop(session: dict, number: int, group: str) -> dict:
    return {"group": group, "host": session["host"], "path": session["path"], "session": session["session"],
            "stop": number, "brief_chars": session["sizes"][number - 1]}


def _short(session: dict, rng: random.Random) -> list[dict]:
    numbers = [n for n, size in enumerate(session["sizes"], 1) if 0 < size <= BUDGET_CHARS]
    return [_stop(session, rng.choice(numbers), "short")] if numbers else []


def pick(found: list[dict], long_sessions: int = LONG_SESSIONS, seed: int = SEED) -> dict:
    """The sample, and the counts of the pool it comes from."""
    sessions = sorted({session["session"]: session for session in found}.values(), key=lambda s: s["session"])
    with_long = [s for s in sessions if any(z > BUDGET_CHARS for z in s["sizes"])]
    rng = random.Random(seed)
    picked = rng.sample(with_long, min(long_sessions, len(with_long)))
    stops = []
    for session in picked:
        numbers = [n for n, size in enumerate(session["sizes"], 1) if size > BUDGET_CHARS]
        stops.append(_stop(session, rng.choice(numbers), "long"))
        stops += _short(session, rng)
    others = [s for s in sessions if s not in picked]
    rng.shuffle(others)
    for session in others:
        if sum(stop["group"] == "short" for stop in stops) >= SHORT_STOPS:
            break
        stops += _short(session, rng)
    pool = {"files": len(found), "sessions": len(sessions), "stops": sum(len(s["sizes"]) for s in sessions),
            "long_stops": sum(z > BUDGET_CHARS for s in sessions for z in s["sizes"]),
            "sessions_with_long_stop": len(with_long), "seed": seed, "cutoff": "2026-12-29T00:00Z"}
    return {"pool": pool, "stops": stops}


def select(out: Path, workers: int = 8) -> dict:
    """The stored sample of `out`, or a new one. The file holds local paths, so it stays untracked."""
    if out.is_file():
        return json.loads(out.read_text())
    with Pool(workers) as pool:
        found = [row for row in pool.map(_sizes, eligible(), chunksize=4) if row is not None]
    sample = pick(found)
    out.write_text(json.dumps(sample, indent=1))
    return sample
