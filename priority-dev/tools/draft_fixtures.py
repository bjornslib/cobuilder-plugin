"""Pick sessions and stops for the labelled fixture set, and write one stop brief for each stop.

Real transcripts and briefs stay local: Git ignores `fixtures/real/`. The manifest lists session ids and
stop numbers only, so it holds no transcript text.

    uv run python tools/draft_fixtures.py --session <path> --session <path> ... [--stops 5]
        [--manifest-out FILE] [--labels-out FILE]
"""
from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from priority.brief import Abstain, build_brief  # noqa: E402
from priority.brief.find_stop import find_stops  # noqa: E402
from priority.transcripts import read_transcript  # noqa: E402
from priority.transcripts.host_transcript_dialect import host_name  # noqa: E402

REAL = ROOT / "fixtures" / "real"


def spread(count: int, wanted: int) -> list[int]:
    """1-based stop numbers, spread evenly over a session. The last stop is always in."""
    if count <= wanted:
        return list(range(1, count + 1))
    step = (count - 1) / (wanted - 1)
    return sorted({round(1 + i * step) for i in range(wanted)})


def draft(session: Path, wanted: int, briefs_out: dict[tuple[str, int], str]) -> dict:
    """Copy one session file to `fixtures/real/<session id>.jsonl` and write the brief of each kept stop.

    A Pi or OMP file also names its host in the manifest entry. `briefs_out` collects each brief by short id and stop.
    """
    transcript = read_transcript(session)
    target = REAL / f"{transcript.session_id}.jsonl"
    if not target.exists():
        shutil.copy(session, target)
    stops = find_stops(transcript.records)
    briefs = REAL / "briefs"
    briefs.mkdir(exist_ok=True)
    kept, skipped = [], []
    for number in spread(len(stops), wanted):
        brief = build_brief(transcript, number)
        if isinstance(brief, Abstain):
            skipped.append({"stop": number, "reason": brief.reason})
            continue
        (briefs / f"{transcript.session_id[:8]}-s{number:03d}.txt").write_text(brief.for_model())
        briefs_out[(transcript.session_id[:8], number)] = brief.for_model()
        kept.append(number)
    entry = {"session": transcript.session_id}
    if transcript.dialect == "pi":
        entry["host"] = host_name(session, "pi")
    return entry | {"stops_in_session": len(stops), "stops": kept, "skipped": skipped}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--session", action="append", required=True, type=Path)
    parser.add_argument("--stops", type=int, default=5)
    parser.add_argument("--manifest-out", type=Path, default=ROOT / "fixtures" / "set-manifest.json")
    parser.add_argument("--labels-out", type=Path, help="Also draft a label for each kept stop with a live model")
    args = parser.parse_args()
    briefs: dict[tuple[str, int], str] = {}
    manifest = [draft(path, args.stops, briefs) for path in args.session]
    args.manifest_out.write_text(json.dumps(manifest, indent=2) + "\n")
    for entry in manifest:
        print(entry["session"][:8], entry["stops_in_session"], "stops;", "kept", entry["stops"], entry["skipped"])
    if args.labels_out:
        from draft_labels import draft_labels  # a lazy import: only the label draft needs litellm and the key

        args.labels_out.write_text(json.dumps(draft_labels(briefs), indent=2) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
