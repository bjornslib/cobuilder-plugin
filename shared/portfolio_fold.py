"""The fold of a portfolio. It counts each epic and slice once, from the tracker only.

`fold_portfolio` is pure: it takes values and reads no file. `collect_portfolio` reads the inputs.
"""
from __future__ import annotations

import re
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

import epic_state_rule
import portfolio_rollup
import slice_state_rule
from member_plan import MemberPlan, read_member_plan
from portfolio import Member, Portfolio
from slice_state_rule import SliceFacts
from tracker_port import reader
from tracker_port.plan_texts import goal_of

SUPERSEDED = "superseded"


@dataclass(frozen=True)
class SliceRecordFacts:
    lifecycle: str
    outcome: str | None


@dataclass(frozen=True)
class TrackerFacts:
    state: Literal["ok", "unreadable", "none"]
    reason: str | None
    slices: Mapping[str, SliceRecordFacts]  # key <program>/<n>
    epics: Mapping[str, str]  # epic id to lifecycle
    program_stage: Mapping[str, str | None]


@dataclass(frozen=True)
class FoldInputs:
    portfolio: Portfolio
    plans: Mapping[str, MemberPlan]
    tracker: TrackerFacts
    program_goal_stage: Mapping[str, str | None]
    unknown_programs: frozenset[str] = frozenset()  # members that no design, plan, or tracker record holds


def _stage_of(program: str, inputs: FoldInputs) -> tuple[str | None, str]:
    stage = inputs.tracker.program_stage.get(program)
    if stage is not None:
        return stage, "tracker"
    goal_stage = inputs.program_goal_stage.get(program)
    if goal_stage is not None:
        return goal_stage, "goal"
    return None, "unread" if inputs.tracker.state == "unreadable" else "none"


def _delivered_epics(portfolio: Portfolio) -> frozenset[str]:
    return frozenset(m.counts_as for m in portfolio.members if m.counts_as and m.left is None)


def _slice_row(member: Member, plan_slice, cut: bool, tracker: TrackerFacts) -> dict:
    held = tracker.slices.get(plan_slice.id) if tracker.state == "ok" else None
    reading = slice_state_rule.read_slice(
        SliceFacts(held.lifecycle if held else None, held.outcome if held else None, cut)
    )
    return {
        "id": plan_slice.id, "epic": plan_slice.epic, "member": member.program, "n": plan_slice.n,
        "title": plan_slice.title, "state": reading.state, "marks": list(reading.marks),
        "evidence": reading.evidence,
    }


def _epic_row(member: Member, epic_id: str, rows: list[dict], tracker: TrackerFacts) -> dict:
    reading = epic_state_rule.read_epic([r["state"] for r in rows], tracker.epics.get(epic_id), tracker.state)
    return {
        "id": epic_id, "member": member.program, "state": reading.state, "board_state": reading.board_state,
        "marks": list(reading.marks), "evidence": reading.evidence,
        "slices": portfolio_rollup.state_counts(r["state"] for r in rows),
    }


def _counted_rows(member: Member, inputs: FoldInputs, cut: bool) -> tuple[list[dict], list[dict]]:
    plan = inputs.plans.get(member.program)
    if member.left is not None or plan is None:
        return [], []
    skipped = _delivered_epics(inputs.portfolio)
    slices: list[dict] = []
    epics: list[dict] = []
    for epic in plan.epics:
        if epic.id in skipped:
            continue
        rows = [_slice_row(member, s, cut, inputs.tracker) for s in epic.slices]
        slices.extend(rows)
        epics.append(_epic_row(member, epic.id, rows, inputs.tracker))
    return slices, epics


def fold_portfolio(inputs: FoldInputs) -> dict:
    """The index entity of one portfolio."""
    portfolio = inputs.portfolio
    members, slices, epics = [], [], []
    for member in portfolio.members:
        stage, source = _stage_of(member.program, inputs)
        member_slices, member_epics = _counted_rows(member, inputs, stage == SUPERSEDED)
        slices.extend(member_slices)
        epics.extend(member_epics)
        members.append({
            "program": member.program, "stage": stage, "stage_source": source,
            "left": {"date": member.left.date, "reason": member.left.reason} if member.left else None,
            "counts_as": member.counts_as,
            "slices": portfolio_rollup.state_counts(r["state"] for r in member_slices),
        })
    return {
        "id": portfolio.name, "name": portfolio.name, "title": portfolio.title, "outcome": portfolio.outcome,
        "status": "ok",
        "evidence": {"tracker": inputs.tracker.state, "reason": inputs.tracker.reason, "merged_pull_requests": None},
        "members": members, "slices": slices, "epics": epics,
        "totals": {"slices": portfolio_rollup.totals(slices), "epics": portfolio_rollup.totals(epics)},
        "warnings": [
            f"unknown member {m.program}: no design, plan, or tracker record holds it, so it counts nothing"
            for m in portfolio.members
            if m.program in inputs.unknown_programs
        ],
    }


def _plan_key(record, program_of_epic: Mapping[str, str]) -> str:
    """The key `<program>/<n>` of a slice record. A beads record may carry another cb id, such as `demo-E1-s2`."""
    if "/" in record.id:
        return record.id
    program = record.envelope.get("feature") or program_of_epic.get(record.parent or "")
    number = record.envelope.get("n")
    if number is None:
        tail = re.search(r"(\d+)$", record.id)
        number = tail.group(1) if tail else None
    if not program or number is None:
        return record.id
    return f"{program}/{number}"


def facts_of_snapshot(snapshot: reader.TrackerSnapshot) -> TrackerFacts:
    """The facts of one tracker read. Each slice record takes the key `<program>/<n>` before the fold runs."""
    if snapshot.error:
        return TrackerFacts("unreadable", snapshot.error, {}, {}, {})
    program_of_epic = {r.id: r.parent for r in snapshot.epics.values() if r.parent}
    return TrackerFacts(
        "ok", None,
        {
            _plan_key(r, program_of_epic): SliceRecordFacts(r.lifecycle, r.envelope.get("outcome"))
            for r in snapshot.slices.values()
        },
        {key: r.lifecycle for key, r in snapshot.epics.items()},
        {key: r.envelope.get("stage") for key, r in snapshot.programs.items()},
    )


def tracker_facts(repo: Path) -> TrackerFacts:
    """Read the tracker once. The files adapter reads State cells, so it counts as no tracker."""
    adapter = reader.open_adapter(repo)
    if adapter is None or adapter.name == "files":
        return TrackerFacts("none", None, {}, {}, {})
    return facts_of_snapshot(reader.snapshot(repo))


def _is_held(program: str, tracker: TrackerFacts, repo: Path) -> bool:
    design = repo / "docs" / "architecture" / "designs" / program
    return design.is_dir() or program in tracker.program_stage or any(k.startswith(f"{program}/") for k in tracker.slices)


def collect_portfolio(repo: Path, portfolio: Portfolio) -> dict:
    """Read the inputs of one portfolio and fold them."""
    programs = [m.program for m in portfolio.members]
    plans = {p: plan for p in programs if (plan := read_member_plan(repo, p)) is not None}
    goals = {p: (goal_of(repo / "docs" / "plans", p) or {}).get("stage") for p in programs}
    tracker = tracker_facts(repo)
    unknown = frozenset(p for p in programs if p not in plans and goals[p] is None and not _is_held(p, tracker, repo))
    return fold_portfolio(FoldInputs(portfolio, plans, tracker, goals, unknown))
