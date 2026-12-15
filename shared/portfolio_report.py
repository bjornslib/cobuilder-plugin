# /// script
# requires-python = ">=3.11"
# dependencies = ["pyyaml>=6,<7"]
# ///
"""Print the status report of one portfolio. The report reads the plans and the tracker, and it writes nothing.

Usage: uv run shared/portfolio_report.py <name> [--json] [--evidence <file>]
       uv run shared/portfolio_report.py integration [--branch <name>]
       gh pr list --state merged --limit 500 --json number,headRefName,mergedAt | uv run shared/portfolio_report.py evidence
Exit codes: 0 report or evidence written, 2 the evidence input is not valid, 4 the portfolio file is missing or invalid.
The `evidence` command reads the `gh pr list` JSON on standard input and writes the `pull_requests` section.
The `integration` command runs local git and writes the `integration` section. The branch comes from `--branch`,
or from the `integration_branch` of a portfolio file.
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import date
from collections.abc import Callable
from pathlib import Path

from integration_evidence import write_integration_section
from member_plan import read_member_plan
from merged_pull_request_evidence import EVIDENCE_FILE, read_pull_request_evidence, write_pull_request_section
from portfolio import read_portfolio_files
from portfolio_fold import collect_portfolio
from portfolio_membership import check_membership
from portfolio_report_text import render_report

EXIT_INVALID = 4
EXIT_BAD_INPUT = 2


def _epics_of(repo: Path) -> Callable[[str], frozenset[str]]:
    def epics_of(program: str) -> frozenset[str]:
        plan = read_member_plan(repo, program)
        return frozenset(epic.id for epic in plan.epics) if plan else frozenset()

    return epics_of


def _table_says(repo: Path) -> dict[str, str]:
    """The State cell word of each slice in the member plans. The report prints it for an unknown slice and counts nothing."""
    plans = (read_member_plan(repo, m.program) for f in read_portfolio_files(repo) if f.portfolio for m in f.portfolio.members)
    return {s.id: s.cell for plan in plans if plan for epic in plan.epics for s in epic.slices}


def _write_evidence(repo: Path) -> int:
    """Read the `gh pr list` JSON on standard input and write the `pull_requests` section."""
    try:
        warnings = write_pull_request_section(repo / EVIDENCE_FILE, sys.stdin.read(), date.today().isoformat())
    except ValueError as error:
        print(f"error: the pull request list is not valid: {error}", file=sys.stderr)
        return EXIT_BAD_INPUT
    for warning in warnings:
        print(f"warning: {warning}", file=sys.stderr)
    return 0


def _write_integration(repo: Path, branch: str | None) -> int:
    """Write the `integration` section for the named branch, or for the branch of a portfolio file."""
    named = branch or next(
        (f.portfolio.integration_branch for f in read_portfolio_files(repo) if f.portfolio and f.portfolio.integration_branch),
        None,
    )
    if named is None:
        print("error: no integration branch: pass --branch or set integration_branch in a portfolio file", file=sys.stderr)
        return EXIT_BAD_INPUT
    try:
        warnings = write_integration_section(repo, repo / EVIDENCE_FILE, named, date.today().isoformat())
    except ValueError as error:
        print(f"error: the integration branch is not readable: {error}", file=sys.stderr)
        return EXIT_BAD_INPUT
    for warning in warnings:
        print(f"warning: {warning}", file=sys.stderr)
    return 0


def main(argv: list[str] | None = None) -> int:
    args_in = sys.argv[1:] if argv is None else argv
    if args_in[:1] == ["evidence"]:
        return _write_evidence(Path.cwd())
    if args_in[:1] == ["integration"]:
        option = argparse.ArgumentParser(prog="portfolio_report.py integration")
        option.add_argument("--branch", help="the integration branch, when it is not in a portfolio file")
        return _write_integration(Path.cwd(), option.parse_args(args_in[1:]).branch)
    parser = argparse.ArgumentParser(prog="portfolio_report.py", description=__doc__.splitlines()[0])
    parser.add_argument("name", help="the portfolio name")
    parser.add_argument("--json", action="store_true", help="print the index entity as JSON")
    parser.add_argument("--evidence", type=Path, help="the merged pull request evidence file")
    args = parser.parse_args(args_in)
    repo = Path.cwd()
    files = check_membership(read_portfolio_files(repo), _epics_of(repo))
    found = next((f for f in files if f.folder == args.name), None)
    if found is None or found.portfolio is None:
        print(found.reason if found else f"no portfolio file for {args.name}", file=sys.stderr)
        return EXIT_INVALID
    entity = collect_portfolio(repo, found.portfolio, args.evidence)
    if args.evidence is None:
        # The entity keeps its own warnings. A missing default file warns once on standard error.
        _, notes = read_pull_request_evidence(repo / EVIDENCE_FILE, named=True)
        for note in notes:
            if note not in entity["warnings"]:
                print(f"warning: {note}", file=sys.stderr)
    print(json.dumps(entity, indent=2) if args.json else render_report(entity, _table_says(repo)), end="\n" if args.json else "")
    return 0


if __name__ == "__main__":
    sys.exit(main())
