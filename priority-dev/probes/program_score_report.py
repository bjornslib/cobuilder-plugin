"""Program score report: the score of a saved program on a Pi and OMP eval output, and the `pi` entry.

Reads the `score stop` lines of one eval output and the manifest of the sample. It prints numbers only, never
brief or reply text. Without --check it writes the report and the `pi` entry of the program in the scores file.

Usage:
  python program_score_report.py EVAL_OUTPUT [--check] [--manifest FILE] [--scores FILE] [--report FILE] [--program FILE]
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from digest_report import interval  # noqa: E402
from priority.evaluation.labels import match_session_key  # noqa: E402
from priority.reading.program_scores import MIN_SESSIONS, program_hash  # noqa: E402

BASELINE = 0.654
SCORE_STOP = re.compile(r"^score stop session=(\S+) stop=(\d+) overall=([0-9.]+).*$", re.MULTILINE)
ERROR_MARKS = (" model_error", " judge_error")
GOAL = ROOT.parent / "docs" / "architecture" / "designs" / "priority-dev-pi-extension" / "goal.json"
GATE_3_MARK = "Claude Code baseline of 0.654"
DEFAULT_MANIFEST = ROOT / "fixtures" / "pi-set-manifest.json"
DEFAULT_SCORES = ROOT / "program-scores.json"
DEFAULT_REPORT = ROOT / "reports" / "pi-score-report.md"
DEFAULT_PROGRAM = ROOT / "probes" / "programs" / "gepa-armC3s-seeded-budget5-seed7.json"


def pass_rule(score: float, rows: list[dict], baseline: float = BASELINE) -> dict:
    """The difference from the baseline and its interval. The interval needs MIN_SESSIONS sessions.

    The score holds when the upper end of the interval is zero or more. Gate 3 fires when it is below zero.
    """
    diff = score - baseline
    if len({row["session"] for row in rows}) < MIN_SESSIONS:
        return {"diff": diff, "diff_interval": None, "holds": False, "gate3_fires": False}
    low, high = interval(rows)
    return {"diff": diff, "diff_interval": [low, high], "holds": high >= 0, "gate3_fires": high < 0}


def read_stops(text: str) -> dict[tuple[str, int], float]:
    """The overall of each stop, keyed by session and stop. A stop with an error mark stays out."""
    stops = {}
    for line in text.splitlines():
        found = SCORE_STOP.match(line)
        if found and not line.endswith(ERROR_MARKS):
            stops[(found.group(1), int(found.group(2)))] = float(found.group(3))
    return stops


def hosts_of(manifest: list[dict], sessions: set[str]) -> dict[str, str]:
    """The host of each session, from the manifest. A session that the manifest lacks raises ValueError."""
    by_id = {entry["session"]: entry for entry in manifest}
    hosts = {}
    for session in sessions:
        key = match_session_key(by_id, session)
        if key is None:
            raise ValueError(f"session {session} is not in the manifest")
        hosts[session] = by_id[key]["host"]
    return hosts


def numbers(stops: dict[tuple[str, int], float], baseline: float = BASELINE) -> dict:
    """The counts and the pass rule of one eval output."""
    values = list(stops.values())
    score = sum(values) / len(values)
    rows = [{"session": session, "diff": value - baseline} for (session, _), value in stops.items()]
    return {"sessions": len({session for session, _ in stops}), "stops": len(values), "score": score,
            **pass_rule(score, rows, baseline)}


def rounded(result: dict) -> dict:
    """The numbers of a result as the entry and the report hold them, to three decimals."""
    out = {key: result[key] for key in ("sessions", "stops")}
    out["score"] = round(result["score"], 3)
    out["diff"] = round(result["diff"], 3)
    out["diff_interval"] = None if result["diff_interval"] is None else [round(v, 3) for v in result["diff_interval"]]
    return out


def result_name(result: dict) -> str:
    return "abort gate 3 fires" if result["gate3_fires"] else "holds" if result["holds"] else "no interval"


def gate_3_wording() -> str:
    """The abort condition of goal.json that gate 3 names."""
    found = [item for item in json.loads(GOAL.read_text(encoding="utf-8"))["abort_if"] if GATE_3_MARK in item]
    if len(found) != 1:
        raise ValueError(f"{GOAL} holds {len(found)} gate 3 conditions, not 1")
    return found[0]


def session_rows(stops: dict[tuple[str, int], float], hosts: dict[str, str]) -> list[str]:
    """One table row for each session: its short id, host, stop count, and mean score."""
    rows = []
    for session in sorted({session for session, _ in stops}):
        values = [value for (name, _), value in stops.items() if name == session]
        rows.append(f"| {session[:8]} | {hosts[session]} | {len(values)} | {sum(values) / len(values):.3f} |")
    return rows


def build_report(result: dict, stops: dict[tuple[str, int], float], hosts: dict[str, str]) -> str:
    entry = rounded(result)
    name = result_name(result)
    span = result["diff_interval"]
    interval_text = "none" if span is None else f"[{entry['diff_interval'][0]:.3f}, {entry['diff_interval'][1]:.3f}]"
    width_text = "n/a" if span is None else f"{span[1] - span[0]:.3f}"
    lines = ["# Pi and OMP score report", "",
             f"- result: {name}", f"- sessions: {entry['sessions']}", f"- stops: {entry['stops']}",
             f"- pi sessions: {sum(1 for host in hosts.values() if host == 'pi')}",
             f"- omp sessions: {sum(1 for host in hosts.values() if host == 'omp')}",
             f"- score: {entry['score']:.3f}", f"- baseline: {BASELINE:.3f}", f"- difference: {entry['diff']:+.3f}",
             f"- interval: {interval_text}", f"- interval width: {width_text}", ""]
    if name == "abort gate 3 fires":
        lines += ["The interval of the difference lies wholly below zero. The abort condition of the goal holds:", "",
                  f"> {gate_3_wording()}", ""]
    elif name == "no interval":
        lines += [f"The sample holds fewer than {MIN_SESSIONS} sessions, so the difference has no interval and the "
                  "score does not hold yet.", ""]
    else:
        lines += ["The interval of the difference spans zero or lies above it, so the score holds.", ""]
    lines += ["| session | host | stops | score |", "|---|---|---|---|", *session_rows(stops, hosts), ""]
    return "\n".join(lines)


def scores_text(data: dict) -> str:
    """JSON with an object on one line when it holds only scalars and lists of scalars."""
    def flat(value) -> bool:
        return not isinstance(value, dict) or all(not isinstance(v, dict) for v in value.values())

    def dump(value, level: int) -> str:
        if flat(value):
            return json.dumps(value)
        pad = "  " * (level + 1)
        body = ",\n".join(f"{pad}{json.dumps(key)}: {dump(item, level + 1)}" for key, item in value.items())
        return "{\n" + body + "\n" + "  " * level + "}"

    return dump(data, 0) + "\n"


def parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="The Pi and OMP score report and the pi entry.")
    parser.add_argument("eval_output", type=Path, help="The output of `priority eval` on the Pi and OMP sample")
    parser.add_argument("--check", action="store_true", help="Print the numbers as JSON, and write nothing")
    parser.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST)
    parser.add_argument("--scores", type=Path, default=DEFAULT_SCORES)
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT)
    parser.add_argument("--program", type=Path, default=DEFAULT_PROGRAM)
    return parser.parse_args(argv)


def run(args: argparse.Namespace) -> int:
    stops = read_stops(args.eval_output.read_text(encoding="utf-8"))
    if not stops:
        raise ValueError(f"{args.eval_output} holds no usable `score stop` line")
    hosts = hosts_of(json.loads(args.manifest.read_text(encoding="utf-8")), {session for session, _ in stops})
    result = numbers(stops)
    if args.check:
        print(json.dumps({**rounded(result), "holds": result["holds"], "gate3_fires": result["gate3_fires"]}))
        return 0
    data = json.loads(args.scores.read_text(encoding="utf-8"))
    program = data.setdefault("programs", {}).setdefault(program_hash(args.program), {"dialects": {}})
    program.setdefault("dialects", {})["pi"] = {"baseline": False, **rounded(result)}
    report = build_report(result, stops, hosts)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(report, encoding="utf-8")
    args.scores.write_text(scores_text(data), encoding="utf-8")
    return 0


def main(argv: list[str] | None = None) -> int:
    try:
        return run(parse_args(argv))
    except (OSError, ValueError, KeyError) as error:
        print(f"program score report failed: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
