"""The neutral rules of add-findings-epic. The adapters apply them: the fake in fake_findings.py, the beads one in beads_findings.py."""

from __future__ import annotations

from dataclasses import dataclass, replace
from pathlib import Path

from .plan_records import program_epic_records
from .port import ArgumentError
from .record import TrackerRecord


@dataclass(frozen=True)
class FindingsPlan:
    epic: TrackerRecord  # the standing epic, from its header row in the plan
    slices: tuple[TrackerRecord, ...]  # one slice for each finding, in row order, each with its finding_key


def parse_findings(pairs: list[str]) -> dict[int, str]:
    # Each pair reads `<number>=<key>`. A bad or repeated number raises before any write.
    findings: dict[int, str] = {}
    for pair in pairs:
        number, separator, key = pair.partition("=")
        if not separator or not number.isdigit() or not key:
            raise ArgumentError(f"a finding must read <number>=<key>, not {pair!r}")
        if int(number) in findings:
            raise ArgumentError(f"the finding number {number} appears twice")
        findings[int(number)] = key
    return findings


def plan_findings_epic(
    plans_dir: Path, epic_id: str, findings: dict[int, str], held: list[TrackerRecord]
) -> FindingsPlan:
    # The plan decides the epic and its rows. The held records decide the refusals. Each refusal raises before any write.
    _refuse_held_ids(epic_id, held)
    _refuse_held_keys(findings, held)
    _refuse_duplicate_keys(findings)
    records = program_epic_records(plans_dir, epic_id)
    epic = next((record for record in records if record.kind == "epic" and record.id == epic_id), None)
    if epic is None:
        raise ArgumentError(f"the plan holds no epic {epic_id}")
    rows = [record for record in records if record.kind == "slice" and record.parent == epic_id]
    # A standing epic waits on no epic: plan_records gives header epics a blocker, and this one drops it.
    epic = replace(epic, blocked_by=())
    return FindingsPlan(epic=epic, slices=_chain(_chosen_rows(rows, findings, epic_id), findings))


def _refuse_held_ids(epic_id: str, held: list[TrackerRecord]) -> None:
    # The epic needs its program record, and the epic id must be new.
    program = epic_id.rpartition("/")[0]
    if not any(record.kind == "program" and record.id == program for record in held):
        raise ArgumentError(f"no program with id {program}")
    if any(record.id == epic_id for record in held):
        raise ArgumentError(f"a record with id {epic_id} already exists")


def _refuse_held_keys(findings: dict[int, str], held: list[TrackerRecord]) -> None:
    # An open slice blocks its key. A closed slice holds a key without blocking it.
    for record in held:
        key = record.envelope.get("finding_key")
        if record.kind == "slice" and record.lifecycle != "closed" and key in findings.values():
            raise ArgumentError(f"the open slice {record.id} already holds the finding key {key}")


def _refuse_duplicate_keys(findings: dict[int, str]) -> None:
    # One finding key names one slice, so two finding numbers may not share a key.
    seen: set[str] = set()
    for key in findings.values():
        if key in seen:
            raise ArgumentError(f"the finding key {key} is given for two rows")
        seen.add(key)


def _chosen_rows(rows: list[TrackerRecord], findings: dict[int, str], epic_id: str) -> list[TrackerRecord]:
    # Each finding number names one row of the epic. The chosen rows keep their plan order.
    numbers = {row.envelope.get("n") for row in rows}
    missing = sorted(number for number in findings if number not in numbers)
    if missing:
        raise ArgumentError(f"the plan holds no row {missing[0]} in epic {epic_id}")
    return [row for row in rows if row.envelope.get("n") in findings]


def _chain(chosen: list[TrackerRecord], findings: dict[int, str]) -> tuple[TrackerRecord, ...]:
    # Each slice waits on the slice before it in row order. The first slice waits on none.
    slices: list[TrackerRecord] = []
    for row in chosen:
        blocked = (slices[-1].id,) if slices else ()
        envelope = {**row.envelope, "finding_key": findings[row.envelope["n"]]}
        slices.append(replace(row, blocked_by=blocked, envelope=envelope))
    return tuple(slices)
