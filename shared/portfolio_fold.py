"""The fold of a portfolio. It counts each epic and slice once, from the tracker only.

`fold_portfolio` is pure: it takes values and reads no file. `collect_portfolio` reads the inputs.
"""
from __future__ import annotations

import re
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

import epic_state_rule
import portfolio_rollup
import slice_state_rule
import slice_hours
import table_drift
from integration_evidence import IntegrationEvidence, read_integration_evidence, slice_numbers_of
from merged_pull_request_evidence import (
    EVIDENCE_FILE, PullRequestEvidence, goal_epic_maps, match_pull_requests, read_pull_request_evidence,
)
from member_plan import MemberPlan, read_member_plan
from portfolio import Member, Portfolio, read_portfolio_files
from portfolio_membership import check_membership, epics_of_plans
from slice_state_rule import SliceFacts
from tracker_port import reader
from tracker_port.plan_texts import goal_of

SUPERSEDED = "superseded"
PLANS_DIR = "docs/plans"


@dataclass(frozen=True)
class SliceRecordFacts:
    lifecycle: str
    outcome: str | None
    score: float | None = None


@dataclass(frozen=True)
class TrackerFacts:
    state: Literal["ok", "unreadable", "none"]
    reason: str | None
    slices: Mapping[str, SliceRecordFacts]  # key <program>/<n>
    epics: Mapping[str, str]  # epic id to lifecycle
    program_stage: Mapping[str, str | None]
    tracks: Mapping[int, tuple[str, ...]] = field(default_factory=dict)  # pull request number to epic ids
    epic_branches: Mapping[str, str] = field(default_factory=dict)  # epic id to branch


@dataclass(frozen=True)
class FoldInputs:
    portfolio: Portfolio
    plans: Mapping[str, MemberPlan]
    tracker: TrackerFacts
    program_goal_stage: Mapping[str, str | None]
    unknown_programs: frozenset[str] = frozenset()  # members that no design, plan, or tracker record holds
    pull_requests: PullRequestEvidence | None = None
    goal_branches: Mapping[str, str] = field(default_factory=dict)  # epic id to branch, from goal.json
    design_epics: Mapping[str, str] = field(default_factory=dict)  # head branch design/<program>/<slug> to epic id
    evidence_warnings: tuple[str, ...] = ()
    integration: IntegrationEvidence | None = None
    hours: Mapping[str, dict] = field(default_factory=dict)  # slice report figures by slice id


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


def _named_numbers(member: Member, inputs: FoldInputs) -> frozenset[int]:
    """The slice numbers of a member that a ref of the integration branch names."""
    if inputs.integration is None or member.slice_branch is None:
        return frozenset()
    return slice_numbers_of(inputs.integration.merged_refs, member.slice_branch)


def _slice_row(
    member: Member, plan_slice, cut: bool, tracker: TrackerFacts, epic_merged: bool = False, named: bool = False,
) -> dict:
    held = tracker.slices.get(plan_slice.id) if tracker.state == "ok" else None
    reading = slice_state_rule.read_slice(SliceFacts(
        held.lifecycle if held else None, held.outcome if held else None, cut, epic_merged, named,
        tracker.state == "ok",
    ))
    return {
        "id": plan_slice.id, "epic": plan_slice.epic, "member": member.program, "n": plan_slice.n,
        "title": plan_slice.title, "state": reading.state,
        "marks": [*reading.marks, *(["tracker unreadable"] if tracker.state == "unreadable" and reading.state != "cut" else [])],
        "evidence": reading.evidence,
    }


def _epic_row(member: Member, epic_id: str, rows: list[dict], tracker: TrackerFacts, matched: bool) -> dict:
    reading = epic_state_rule.read_epic([r["state"] for r in rows], tracker.epics.get(epic_id), tracker.state, matched)
    return {
        "id": epic_id, "member": member.program, "state": reading.state, "board_state": reading.board_state,
        "marks": list(reading.marks), "evidence": reading.evidence,
        "slices": portfolio_rollup.state_counts(r["state"] for r in rows),
    }


def _counted_rows(
    member: Member, inputs: FoldInputs, cut: bool, merged: frozenset[str],
) -> tuple[list[dict], list[dict]]:
    plan = inputs.plans.get(member.program)
    if member.left is not None or plan is None:
        return [], []
    skipped = _delivered_epics(inputs.portfolio)
    numbers = _named_numbers(member, inputs)
    slices: list[dict] = []
    epics: list[dict] = []
    for epic in plan.epics:
        if epic.id in skipped:
            continue
        rows = [_slice_row(member, s, cut, inputs.tracker, named=s.n in numbers) for s in epic.slices]
        matched = epic.id in merged
        if matched and all(r["state"] in ("validated", "integrated", "cut") for r in rows):
            rows = [_slice_row(member, s, cut, inputs.tracker, True, s.n in numbers) for s in epic.slices]
        slices.extend(rows)
        epics.append(_epic_row(member, epic.id, rows, inputs.tracker, matched))
    return slices, epics


def _pull_request_matches(inputs: FoldInputs) -> tuple[frozenset[str], list[dict]]:
    if inputs.pull_requests is None:
        return frozenset(), []
    branches = {**inputs.goal_branches, **inputs.tracker.epic_branches}
    return match_pull_requests(inputs.pull_requests.pull_requests, inputs.tracker.tracks, branches, inputs.design_epics)


def _behind_lines(slices: list[dict], inputs: FoldInputs) -> list[dict]:
    """A drift line for each tracker slice that is not closed while a ref of the integration branch names it."""
    members = {m.program: _named_numbers(m, inputs) for m in inputs.portfolio.members}
    lines = []
    for row in slices:
        held = inputs.tracker.slices.get(row["id"]) if inputs.tracker.state == "ok" else None
        if held and held.lifecycle in ("open", "in_progress") and row["n"] in members[row["member"]]:
            lines.append({
                "id": row["id"], "table_says": row["state"], "derived": "integrated",
                "repair": f"tracker.py set-slice-state {row['id']} closed --score <score> --attempts <n>",
            })
    return lines


def _table_lines(slices: list[dict], inputs: FoldInputs, held: list[dict]) -> list[dict]:
    """A drift line for each counted slice whose State cell disagrees with the tracker. One line for each slice."""
    if inputs.tracker.state != "ok":
        return []
    cells = {s.id: s.cell for plan in inputs.plans.values() for epic in plan.epics for s in epic.slices}
    rows = [{**row, "cell": cells.get(row["id"], "")} for row in slices]
    seen = {line["id"] for line in held}
    return [line for line in table_drift.drift_lines(rows, PLANS_DIR) if line["id"] not in seen]


def _integration_line(slices: list[dict], inputs: FoldInputs) -> dict | None:
    """The merge count of the integration branch, beside the number of counted slices that a ref names."""
    if inputs.integration is None:
        return None
    members = {m.program: _named_numbers(m, inputs) for m in inputs.portfolio.members}
    matched = sum(1 for row in slices if row["n"] in members[row["member"]])
    return {"branch": inputs.integration.branch, "merge_commits": inputs.integration.merge_commits, "matched_slices": matched}


def _clash_warnings(slices: list[dict]) -> list[str]:
    """One warning for each slice number that two counted members hold. The ids differ, so the counts stay separate."""
    by_number: dict[int, list[str]] = {}
    for row in slices:
        by_number.setdefault(row["n"], []).append(row["id"])
    return [
        f"slice number {n} clashes in {', '.join(ids)}, and the counts stay separate"
        for n, ids in sorted(by_number.items())
        if len({i.split("/", 1)[0] for i in ids}) > 1
    ]


def fold_portfolio(inputs: FoldInputs) -> dict:
    """The index entity of one portfolio."""
    portfolio = inputs.portfolio
    members, slices, epics = [], [], []
    merged, unmatched = _pull_request_matches(inputs)
    for member in portfolio.members:
        stage, source = _stage_of(member.program, inputs)
        member_slices, member_epics = _counted_rows(member, inputs, stage == SUPERSEDED, merged)
        slices.extend(member_slices)
        epics.extend(member_epics)
        members.append({
            "program": member.program, "stage": stage, "stage_source": source,
            "left": {"date": member.left.date, "reason": member.left.reason} if member.left else None,
            "counts_as": member.counts_as,
            "slices": portfolio_rollup.state_counts(r["state"] for r in member_slices),
        })
    entity = {
        "id": portfolio.name, "name": portfolio.name, "title": portfolio.title, "outcome": portfolio.outcome,
        "status": "ok",
        "evidence": {
            "tracker": inputs.tracker.state, "reason": inputs.tracker.reason,
            "merged_pull_requests": inputs.pull_requests.fetched if inputs.pull_requests else None,
            "integration": _integration_line(slices, inputs),
        },
        "members": members, "slices": slices, "epics": epics,
        "totals": {
            "slices": portfolio_rollup.totals(slices),
            "epics": portfolio_rollup.totals(epics, portfolio_rollup.EPIC_STATES),
        },
        "score": portfolio_rollup.score_line(slices, {k: v.score for k, v in inputs.tracker.slices.items()}),
        "hours": portfolio_rollup.hours_line(slices, inputs.hours),
        "warnings": [
            *(
                [f"the tracker is unreadable ({inputs.tracker.reason}), so every slice reads unknown unless the integration branch names it"]
                if inputs.tracker.state == "unreadable" else []
            ),
            *(
                f"unknown member {m.program}: no design, plan, or tracker record holds it, so it counts nothing"
                for m in portfolio.members
                if m.program in inputs.unknown_programs and m.left is None
            ),
            *_clash_warnings(slices),
            *inputs.evidence_warnings,
        ],
    }
    if inputs.pull_requests is not None:
        entity["unmatched_pull_requests"] = unmatched
    behind = _behind_lines(slices, inputs) if inputs.integration is not None else []
    table = _table_lines(slices, inputs, behind)
    drifted = {line["id"] for line in table}
    for row in slices:
        if row["id"] in drifted:
            row["marks"] = [*row["marks"], "table drift"]
    drift = [*behind, *table]
    if drift or inputs.integration is not None:
        entity["drift"] = drift
    return entity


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
            _plan_key(r, program_of_epic): SliceRecordFacts(r.lifecycle, r.envelope.get("outcome"), r.envelope.get("score"))
            for r in snapshot.slices.values()
        },
        {key: r.lifecycle for key, r in snapshot.epics.items()},
        {key: r.envelope.get("stage") for key, r in snapshot.programs.items()},
        _tracks_of(snapshot),
        {key: r.envelope["branch"] for key, r in snapshot.epics.items() if r.envelope.get("branch")},
    )


def _tracks_of(snapshot: reader.TrackerSnapshot) -> dict[int, tuple[str, ...]]:
    """The epic ids of each pull request record, by pull request number. The number comes from `gh-<number>`."""
    held: dict[int, tuple[str, ...]] = {}
    for record in snapshot.pull_requests.values():
        found = re.fullmatch(r"gh-(\d+)", record.external_ref or "")
        if found:
            held[int(found.group(1))] = record.tracks
    return held


def tracker_facts(repo: Path, snapshot: reader.TrackerSnapshot | None = None) -> TrackerFacts:
    """Read the tracker once, or use the snapshot that the caller holds. The files adapter counts as no tracker."""
    adapter = reader.open_adapter(repo)
    if adapter is None or adapter.name == "files":
        return TrackerFacts("none", None, {}, {}, {})
    return facts_of_snapshot(snapshot or reader.snapshot(repo))


def _is_held(program: str, tracker: TrackerFacts, repo: Path) -> bool:
    design = repo / "docs" / "architecture" / "designs" / program
    return design.is_dir() or program in tracker.program_stage or any(k.startswith(f"{program}/") for k in tracker.slices)


def collect_portfolio(
    repo: Path, portfolio: Portfolio, evidence_path: Path | None = None, snapshot: reader.TrackerSnapshot | None = None,
) -> dict:
    """Read the inputs of one portfolio and fold them. A named evidence file that is missing warns."""
    programs = [m.program for m in portfolio.members]
    plans = {p: plan for p in programs if (plan := read_member_plan(repo, p)) is not None}
    goal_files = {p: goal_of(repo / "docs" / "plans", p) for p in programs}
    stages = {p: (goal or {}).get("stage") for p, goal in goal_files.items()}
    tracker = tracker_facts(repo, snapshot)
    unknown = frozenset(p for p in programs if p not in plans and stages[p] is None and not _is_held(p, tracker, repo))
    left = {m.program for m in portfolio.members if m.left is not None}
    no_plan = [
        f"member {p} holds a design but no plan folder, so its slice hours are unknown"
        for p in programs
        if p not in left and p not in plans and (repo / "docs" / "architecture" / "designs" / p).is_dir()
        and not (repo / "docs" / "plans" / p).is_dir()
    ]
    maps = [goal_epic_maps(p, goal) for p, goal in goal_files.items()]
    bad_epics = [
        f"the goal.json of {p} holds epics that is not a list, so the report ignores its epics"
        for p, goal in goal_files.items()
        if goal and goal.get("epics") is not None and not isinstance(goal["epics"], list)
    ]
    evidence, warnings = read_pull_request_evidence(evidence_path or repo / EVIDENCE_FILE, evidence_path is not None)
    return fold_portfolio(FoldInputs(
        portfolio, plans, tracker, stages, unknown, evidence,
        {epic: branch for branches, _ in maps for epic, branch in branches.items()},
        {head: epic for _, designs in maps for head, epic in designs.items()},
        (*warnings, *no_plan, *bad_epics), read_integration_evidence(repo / EVIDENCE_FILE),
        {report["id"]: report for report in slice_hours.collect(repo)},
    ))


def _invalid_entity(folder: str, reason: str | None) -> dict:
    """The entity of an invalid file. It holds each key of a valid entity with an empty value, so a reader never fails."""
    return {
        "id": folder, "name": folder, "title": folder, "outcome": "", "status": "invalid", "reason": reason,
        "evidence": {"tracker": "none", "reason": None, "merged_pull_requests": None},
        "members": [], "slices": [], "epics": [], "totals": None, "score": None, "hours": None,
        "drift": [], "unmatched_pull_requests": [], "warnings": [],
    }


def collect_portfolios(
    repo: Path, snapshot: reader.TrackerSnapshot, only: str | None = None,
) -> tuple[list[dict], list[str]]:
    """The index entity of each portfolio file, and one warning for each invalid file. An invalid file counts nothing."""
    entities: list[dict] = []
    warnings: list[str] = []
    for found in check_membership(read_portfolio_files(repo), epics_of_plans(repo)):
        if only is not None and found.folder != only:
            continue
        if found.portfolio is None:
            entities.append(_invalid_entity(found.folder, found.reason))
            warnings.append(f"portfolio {found.folder} is invalid: {found.reason}")
            continue
        entity = collect_portfolio(repo, found.portfolio, snapshot=snapshot)
        entity.setdefault("drift", [])
        entity.setdefault("unmatched_pull_requests", [])
        entities.append(entity)
    return entities, warnings
