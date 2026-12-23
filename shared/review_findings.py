#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# dependencies = []
# ///
"""Join the habit and structure findings of one review into one keyed record.

Usage: uv run shared/review_findings.py join --repo <dir> --habit <file> --structure <file> [--judgments <file> ...] --out <record.json>
       uv run shared/review_findings.py scan --repo <dir> --out <habit-scan-all.json>
       uv run shared/review_findings.py render --record <review-findings.json> --into <technical report>
       uv run shared/review_findings.py gate  --record <review-findings.json> --marks <review-marks-date.json>

Each finding gets a review key and the blob hash of its file at the record commit. Every
finding starts with the judgment `unjudged` and the mark null. The command exits 1 and
writes no record when the habit record is incomplete or git fails. It exits 2 for a usage
error. The record commit is the `commit` of the structure record, or HEAD when that is null.

`scan` runs `habit-sensors --all` in the repo and writes the full-tree habit record. It writes
the record in every case, and exits 1 with the reason on stderr when `available` or
`run_complete` is false.

`render` writes one finding type block for each type of the record between the marker pair of
the technical report. It inlines the page styles and the page script, and writes no mark into
the record. It exits 1 when the record is unreadable or the report holds no marker pair, or more
than one.

`gate` checks one marks file against the record. It fails on a key that occurs twice, a mark
value outside fix, drop, and undecided, or a file with no marks object: it prints
{"ok": false, "error": ...} on stdout, exits 1, and writes no record. On a pass it sets the
effective mark of every finding and the marks block, writes the record, prints the result as
JSON, and exits 0. A stale key or a differing record_commit never fails the gate.
"""
from __future__ import annotations

import argparse
import dataclasses
import datetime
import json
import sys
from pathlib import Path

from review_findings_lib import gate, gitfiles, join, judgments, render, scan, sources


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="review_findings.py", description=__doc__.splitlines()[0])
    commands = parser.add_subparsers(dest="command", required=True)
    scanner = commands.add_parser("scan", help="run habit-sensors --all and write the full-tree habit record")
    scanner.add_argument("--repo", required=True, type=Path, help="the git repo to scan")
    scanner.add_argument("--out", required=True, type=Path, help="where to write the habit record")
    joiner = commands.add_parser("join", help="key the findings and write the joined record")
    joiner.add_argument("--repo", required=True, type=Path, help="the git repo that the scan read")
    joiner.add_argument("--habit", required=True, type=Path, help="the habit record")
    joiner.add_argument("--structure", required=True, type=Path, help="the structure record")
    joiner.add_argument("--judgments", nargs="+", type=Path, default=[], metavar="FILE",
                        help="judgment files to apply by review key")
    joiner.add_argument("--out", required=True, type=Path, help="where to write the joined record")
    renderer = commands.add_parser("render", help="write the finding type blocks into the technical report")
    renderer.add_argument("--record", required=True, type=Path, help="the joined findings record")
    renderer.add_argument("--into", required=True, type=Path, help="the technical report to render into")
    gater = commands.add_parser("gate", help="check the marks file and write the effective marks into the record")
    gater.add_argument("--record", required=True, type=Path, help="the joined findings record")
    gater.add_argument("--marks", required=True, type=Path, help="the marks file to check")
    return parser


def _load(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def _join(args: argparse.Namespace) -> int:
    names = {"habit": args.habit.name, "structure": args.structure.name}
    try:
        record = join.build_record(args.repo, _load(args.habit), _load(args.structure), names)
        unmatched = judgments.apply_judgments(record, [_load(p) for p in args.judgments], args.repo)
    except (sources.SourceError, gitfiles.GitError, judgments.JudgmentError, OSError, ValueError) as exc:
        print(f"review_findings: {exc}", file=sys.stderr)
        return 1
    args.out.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
    types: dict[str, int] = {}
    for finding in record["findings"]:
        types[finding["type"]] = types.get(finding["type"], 0) + 1
    judged = sum(1 for f in record["findings"] if f["judgment"]["value"] != join.UNJUDGED)
    summary = {"ok": True, "findings": len(record["findings"]), "types": types,
               "judged": judged, "unmatched": unmatched}
    print(json.dumps(summary))
    return 0


def _scan(args: argparse.Namespace) -> int:
    record = scan.scan_all(args.repo)
    try:
        args.out.write_text(json.dumps(record, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    except OSError as exc:
        print(f"review_findings: {exc}", file=sys.stderr)
        return 1
    print(json.dumps({"ok": True, "available": record["available"], "run_complete": record["run_complete"]}))
    if record["available"] is not True or record["run_complete"] is not True:
        reason = record.get("available_reason") or "the scan run did not complete"
        print(f"review_findings: {reason}", file=sys.stderr)
        return 1
    return 0


def _render(args: argparse.Namespace) -> int:
    try:
        record = _load(args.record)
        report = args.into.read_text(encoding="utf-8")
        text = render.render_into(report, record, args.record.name)
        args.into.write_text(text, encoding="utf-8")
        sections = len({finding["type"] for finding in record.get("findings", [])})
    except (render.RenderError, OSError, ValueError) as exc:
        print(f"review_findings: {exc}", file=sys.stderr)
        return 1
    print(json.dumps({"ok": True, "sections": sections}))
    return 0


def _gate(args: argparse.Namespace) -> int:
    try:
        record = _load(args.record)
        marks = gate.load_marks(args.marks.read_text(encoding="utf-8"))
        result = gate.check(record, marks)
        source = {"file": str(args.marks), "record_commit": marks.get("record_commit"),
                  "checked_on": datetime.date.today().isoformat()}
        gate.apply_marks(record, marks, result, source)
        args.record.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
    except (gate.GateFailure, OSError, ValueError) as exc:
        print(json.dumps({"ok": False, "error": str(exc)}))
        return 1
    print(json.dumps(dataclasses.asdict(result)))
    return 0


def main(argv: list[str] | None = None) -> int:
    args = _parser().parse_args(argv)
    if args.command == "scan":
        return _scan(args)
    if args.command == "render":
        return _render(args)
    if args.command == "gate":
        return _gate(args)
    return _join(args)


if __name__ == "__main__":
    sys.exit(main())
