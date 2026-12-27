"""The rules that run across portfolio files: one program in one portfolio, and a counts_as that names an epic of another member."""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import replace
from pathlib import Path

from member_plan import read_member_plan
from portfolio import PortfolioFile


def _folders_by_program(files: list[PortfolioFile]) -> dict[str, list[str]]:
    held: dict[str, list[str]] = {}
    for found in files:
        if found.portfolio is None:
            continue
        for program in dict.fromkeys(m.program for m in found.portfolio.members):
            held.setdefault(program, []).append(found.folder)
    return held


def _reason_of(found: PortfolioFile, held: dict[str, list[str]], epics_of: Callable[[str], frozenset[str]]) -> str | None:
    portfolio = found.portfolio
    if portfolio is None:
        return found.reason
    where = f"{found.folder}/portfolio.json"
    listed = [m.program for m in portfolio.members]
    for program in dict.fromkeys(listed):
        if listed.count(program) > 1:
            return f"{where}: program {program} is listed twice"
    for member in portfolio.members:
        others = [folder for folder in held[member.program] if folder != found.folder]
        if others:
            return f"{where}: program {member.program} is also in portfolio {', '.join(others)}"
    for member in portfolio.members:
        if member.counts_as is None:
            continue
        if member.counts_as in epics_of(member.program):
            return f"{where}: counts_as {member.counts_as} of {member.program} names an epic of the member itself"
        if member.counts_as not in frozenset().union(*(epics_of(m.program) for m in portfolio.members)):
            return f"{where}: counts_as {member.counts_as} of {member.program} names no epic of a member"
    return None


def check_membership(
    files: list[PortfolioFile], epics_of: Callable[[str], frozenset[str]]
) -> list[PortfolioFile]:
    """Return each file. A file that breaks a rule gives a reason and no portfolio."""
    held = _folders_by_program(files)
    checked = []
    for found in files:
        reason = _reason_of(found, held, epics_of)
        checked.append(found if reason == found.reason else replace(found, portfolio=None, reason=reason))
    return checked


def epics_of_plans(repo: Path) -> Callable[[str], frozenset[str]]:
    """The reader of epic ids for check_membership: the epics of the plan folder of a program."""

    def epics_of(program: str) -> frozenset[str]:
        plan = read_member_plan(repo, program)
        return frozenset(epic.id for epic in plan.epics) if plan else frozenset()

    return epics_of
