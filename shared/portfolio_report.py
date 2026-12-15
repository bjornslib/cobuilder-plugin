# /// script
# requires-python = ">=3.11"
# dependencies = ["pyyaml>=6,<7"]
# ///
"""Print the status report of one portfolio. The report reads the plans and the tracker, and it writes nothing.

Usage: uv run shared/portfolio_report.py <name> [--json]
Exit codes: 0 report, 4 the portfolio file is missing or invalid.
"""
from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Callable
from pathlib import Path

from member_plan import read_member_plan
from portfolio import read_portfolio_files
from portfolio_fold import collect_portfolio
from portfolio_membership import check_membership
from portfolio_report_text import render_report

EXIT_INVALID = 4


def _epics_of(repo: Path) -> Callable[[str], frozenset[str]]:
    def epics_of(program: str) -> frozenset[str]:
        plan = read_member_plan(repo, program)
        return frozenset(epic.id for epic in plan.epics) if plan else frozenset()

    return epics_of


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="portfolio_report.py", description=__doc__.splitlines()[0])
    parser.add_argument("name", help="the portfolio name")
    parser.add_argument("--json", action="store_true", help="print the index entity as JSON")
    args = parser.parse_args(argv)
    repo = Path.cwd()
    files = check_membership(read_portfolio_files(repo), _epics_of(repo))
    found = next((f for f in files if f.folder == args.name), None)
    if found is None or found.portfolio is None:
        print(found.reason if found else f"no portfolio file for {args.name}", file=sys.stderr)
        return EXIT_INVALID
    entity = collect_portfolio(repo, found.portfolio)
    print(json.dumps(entity, indent=2) if args.json else render_report(entity), end="\n" if args.json else "")
    return 0


if __name__ == "__main__":
    sys.exit(main())
