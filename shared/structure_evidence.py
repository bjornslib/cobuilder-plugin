#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# dependencies = ["pyyaml>=6,<7"]
# ///
"""Write the evidence packet of one slice diff, for VALIDATE.

The packet holds facts and no verdict. It lists the added and modified files of the diff, the
Python contract drift with the callers that each change may reach, the boundary edges on the
diff, the prose rules of each touched context, and the vocabulary leads. VALIDATE judges each fact.

Usage: uv run shared/structure_evidence.py [--base <sha>] [--epic-base <sha>] --out <packet.json>
       uv run shared/structure_evidence.py --repo [--since <sha>] [--compare <file>] --out <record.json>

Without --base, the diff starts at the merge-base with the default branch. With --epic-base,
each finding gets the fact in_epic_scope, true when its path is an epic file or a file that
an epic file imports directly. The --repo mode
writes the whole-repository record, and --compare adds the trend of each finding. A git error
or a helper that does not import gives one not_analysed line and no finding. A file that does
not parse gives one not_analysed line. The script exits 0, or 2 for a usage error.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from typing import Any

# The helpers sit in the structure package beside this file. The folder goes on sys.path
# before the imports, so that a run from any working folder finds them.
_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

try:
    from structure.config import Config, drop_excluded, load_config
    from structure.epic_scope import add_epic_scope
    from structure.git import GitError, added_lines, merge_base, repo_top, slice_files
    from structure.packet import _evidence, _files, _packet
    from structure.repo import record_here
    from structure.rename_drift import drift_with_renames
    from structure.slice.drift import callers_untouched
    from structure.slice.edges import edge_part, prose_rules, read_records
    from structure.slice.reuse import copy_part, locality_part
    from structure.slice.signals import coach_part, with_keys
    from structure.slice.vocab import vocabulary_part
except (ImportError, SyntaxError) as error:  # the run still writes one packet, see main
    IMPORT_FAILURE: str | None = str(error) or type(error).__name__
else:
    IMPORT_FAILURE = None

try:
    import yaml
except ImportError:  # the line reader reads the records, and the packet says so
    yaml = None

__all__ = ["added_lines", "build_packet", "callers_untouched", "main", "slice_files"]

NO_BASE = "not analysed: no merge-base with the default branch. Pass --base <sha>."


def build_packet(root: Path, base: str | None) -> dict[str, Any]:
    """Return the evidence packet for the diff from base to the work tree of the repo at root."""
    if base is None:
        return _packet(None, _files([], []), [], _evidence([], []), [NO_BASE])
    config = load_config(root)
    notes = [] if config.problem is None else [config.problem]
    try:
        return _analyse(root, base, config, notes)
    except GitError as error:
        line = _one_line(f"not analysed: {error}")
        return _packet(base, _files([], []), [], _evidence([], []), [*notes, line])


def _analyse(root: Path, base: str, config: Config, notes: list[str]) -> dict[str, Any]:
    """Return the packet of a diff that git can read. A GitError goes to the caller."""
    raw = slice_files(root, base)
    added, dropped_added = drop_excluded(raw["added"], config)
    modified, dropped_modified = drop_excluded(raw["modified"], config)
    diff = set(added) | set(modified)
    parse = _yaml_parse if yaml is not None else None
    boundaries, record_notes = read_records(root, parse)
    drift, moves, drift_notes = drift_with_renames(root, base, modified, diff, config)
    edges, edge_notes = edge_part(root, base, added, modified, boundaries)
    copies, copy_notes = copy_part(root, base, added, modified, config)
    locality, locality_notes = locality_part(root, added, config)
    leads, lead_notes = vocabulary_part(root, base, _files(added, modified), boundaries, config)
    coach, coach_notes = coach_part(root, added, config)
    rules = prose_rules(sorted(diff), boundaries)
    all_notes = [
        *notes, *dropped_added, *dropped_modified, *record_notes, *drift_notes, *edge_notes,
        *copy_notes, *locality_notes, *lead_notes, *coach_notes,
    ]
    return _packet(
        base, _files(added, modified), with_keys([*drift, *edges, *copies, *coach]),
        _evidence(rules, moves, locality, leads), all_notes,
    )


def _yaml_parse(text: str) -> Any:
    """Return the YAML data of one boundary record, or None when YAML cannot read the text."""
    try:
        return yaml.safe_load(text)
    except yaml.YAMLError:
        return None


def _one_line(text: str) -> str:
    """Return the text with each run of white space made one space, so that it fits one line."""
    return " ".join(text.split())


def _one_line_packet(base: str | None, text: str) -> dict[str, Any]:
    """Return a packet with no finding and one not_analysed line."""
    return _packet(base, _files([], []), [], _evidence([], []), [_one_line(text)])


def _fallback_packet(base: str | None, failure: str) -> dict[str, Any]:
    """Return the packet keys of packet.py with no import of it, for a run with no helpers."""
    note = _one_line(f"not analysed: the structure helpers did not import: {failure}")
    leads: dict[str, list[Any]] = {"avoid_candidates": [], "defined_terms_used": [], "new_tokens": []}
    evidence = {"boundary_rules_for_agent": [], "vocabulary": leads, "moves": [],
                "consumer_locality": []}
    return {"schema": 1, "base": base, "files": {"added": [], "modified": []}, "findings": [],
            "evidence": evidence, "not_analysed": [note]}


def _packet_here(base: str | None, epic_base: str | None) -> dict[str, Any]:
    """Return the packet of the repo that holds the working folder, with the epic scope if asked."""
    if IMPORT_FAILURE is not None:
        return _fallback_packet(base, IMPORT_FAILURE)
    try:
        root = repo_top(Path.cwd())
    except GitError as error:
        return _one_line_packet(base, f"not analysed: {error}")
    packet = build_packet(root, base or merge_base(root))
    if epic_base is not None:
        add_epic_scope(root, epic_base, packet)
    return packet


def _record_here(since: str | None, compare: str | None) -> dict[str, Any]:
    """Return the whole-repository record of the repo that holds the working folder."""
    if IMPORT_FAILURE is not None:  # the record keys of repo.py, with no import of it
        note = _one_line(f"not analysed: {IMPORT_FAILURE}")
        keys = ("schema", "commit", "since", "window_days", "findings", "folders")
        return {**dict.fromkeys(keys), "schema": 1, "since": since, "findings": [],
                "folders": [], "not_analysed": [note]}
    return record_here(since, _yaml_parse if yaml is not None else None, compare)


def _parser() -> argparse.ArgumentParser:
    """Return the parser with its options."""
    parser = argparse.ArgumentParser(description="Write the evidence packet of one slice diff.")
    parser.add_argument(
        "--base",
        metavar="SHA",
        help="the slice base; by default the merge-base with the default branch",
    )
    parser.add_argument(
        "--epic-base",
        metavar="SHA",
        help="the epic base: each finding gets the fact in_epic_scope",
    )
    parser.add_argument("--repo", action="store_true", help="write the whole-repository record")
    parser.add_argument("--since", metavar="SHA", help="with --repo: the base of contract drift")
    parser.add_argument("--compare", metavar="PATH", help="with --repo: the previous record")
    parser.add_argument("--out", required=True, metavar="PATH", help="the file to write")
    return parser


def main(argv: list[str]) -> int:
    """Write the packet, or the record with --repo, to the --out path. A usage error exits 2."""
    parser = _parser()
    args = parser.parse_args(argv)
    if (args.repo and args.base is not None) or (args.since is not None and not args.repo):
        parser.error("--base is for a slice packet, and --since is for --repo")
    if args.compare is not None and not args.repo:
        parser.error("--compare is for --repo")
    if args.epic_base is not None and args.repo:
        parser.error("--epic-base is for a slice packet, not for --repo")
    if args.repo:
        data = _record_here(args.since, args.compare)
    else:
        data = _packet_here(args.base, args.epic_base)
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    print(out.resolve())
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
