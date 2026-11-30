"""The structure gate: each confirmed structure finding of a slice needs a route.

VALIDATE writes a ### Structure block. Each confirmed item has a Key line, which
holds the finding key, and a Scope line. The gate passes a key when a tidy slice
routes it. A tidy slice routes a key when it holds the key in finding_keys, it
is not escalated or skipped, its lifecycle is open, in_progress, or closed, and
it comes after the slice under check. The gate also passes a key when a slice
records it, and an epic key that only a slice records also needs an escalated
tidy slice after the slice under check. A third tidy slice in a row fails the gate.

verify_gate.py --plan <dir> --slice <N> runs this check after the agent-use check.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "shared"))
import agent_use  # noqa: E402
from tracker_port import reader  # noqa: E402
from tracker_port.record import TrackerRecord  # noqa: E402

TIDY_CAP = 2
ITEM_RE = re.compile(r"^- \[(\w+)\]")
KEY_RE = re.compile(r"^\s+Key:\s*(.*)$")
SCOPE_RE = re.compile(r"^\s+Scope:\s*(.*)$")


def structure_section(text: str) -> str:
    """Return the lines under the ### Structure heading, up to the next heading."""
    lines = text.splitlines()
    start = next((i for i, line in enumerate(lines) if line.strip() == "### Structure"), None)
    if start is None:
        return ""
    end = next((i for i in range(start + 1, len(lines)) if lines[i].startswith("#")), len(lines))
    return "\n".join(lines[start + 1 : end])


def read_field(item: dict, line: str) -> None:
    """Set the key or the scope of one item from an indented Key or Scope line."""
    key = KEY_RE.match(line)
    scope = SCOPE_RE.match(line)
    if key:
        item["key"] = key.group(1).strip() or None
    if scope:
        item["scope"] = scope.group(1).strip()


def structure_items(text: str) -> list[dict]:
    """Return each item of the Structure block with its label, head line, key, and scope."""
    items: list[dict] = []
    current: dict | None = None
    for line in structure_section(text).splitlines():
        head = ITEM_RE.match(line)
        if head:
            current = {"label": head.group(1), "head": line, "key": None, "scope": None}
            items.append(current)
        elif current is not None and line.startswith(" "):
            read_field(current, line)
        else:
            current = None
    return items


def is_tidy(record: TrackerRecord) -> bool:
    return bool(record.envelope.get("tidy"))


def is_escalated(record: TrackerRecord) -> bool:
    """True when the slice ended escalated: escalate() sets the flag, skip_slice sets the outcome."""
    return bool(record.envelope.get("escalated")) or record.envelope.get("outcome") == "escalated"


def is_skipped(record: TrackerRecord) -> bool:
    return record.envelope.get("outcome") == "skipped"


def tidy_keys(record: TrackerRecord) -> tuple:
    return tuple(record.envelope.get("finding_keys") or ())


def comes_after(record: TrackerRecord, slice_id: str, by_id: dict[str, TrackerRecord]) -> bool:
    """True when a tidy record comes after slice_id: its blocked_by chain, followed through tidy slices only, reaches slice_id.

    A non-tidy record ends the walk. A seen set stops a cycle.
    """
    stack, seen = [record], set()
    while stack:
        current = stack.pop()
        if current.id in seen or not is_tidy(current):
            continue
        seen.add(current.id)
        if slice_id in current.blocked_by:
            return True
        stack.extend(by_id[b] for b in current.blocked_by if b in by_id)
    return False


def routed_by_tidy(key: str, slice_id: str, by_id: dict[str, TrackerRecord]) -> bool:
    """True when a tidy slice after slice_id is open, in progress, or closed and holds the key. Escalated and skipped slices never route."""
    return any(
        is_tidy(r)
        and r.lifecycle in ("open", "in_progress", "closed")
        and not is_escalated(r)
        and not is_skipped(r)
        and key in tidy_keys(r)
        and comes_after(r, slice_id, by_id)
        for r in by_id.values()
    )


def escalated_for(key: str, slice_id: str, by_id: dict[str, TrackerRecord]) -> bool:
    """True when an escalated tidy slice after slice_id holds the key."""
    return any(
        is_tidy(r) and is_escalated(r) and key in tidy_keys(r) and comes_after(r, slice_id, by_id)
        for r in by_id.values()
    )


def recorded_by(key: str, records: list[TrackerRecord]) -> bool:
    """True when a slice holds the key as its finding_key."""
    return any(r.envelope.get("finding_key") == key for r in records)


def has_route(item: dict, slice_id: str, by_id: dict[str, TrackerRecord]) -> bool:
    """An outside key needs a route or a record. An epic key needs a route, or a record and an escalated tidy slice after slice_id."""
    key = item["key"]
    if routed_by_tidy(key, slice_id, by_id):
        return True
    if not recorded_by(key, list(by_id.values())):
        return False
    return item["scope"] == "outside" or escalated_for(key, slice_id, by_id)


def item_reasons(item: dict, slice_id: str, by_id: dict[str, TrackerRecord]) -> list[str]:
    """Return the failure reason of one confirmed item, or an empty list when it has a route after slice_id."""
    if item["key"] is None:
        return [f"confirmed item has no Key line: {item['head']}"]
    if has_route(item, slice_id, by_id):
        return []
    note = (
        ""
        if item["scope"] == "outside"
        else " An epic finding recorded only in the standing program also needs an escalated tidy slice."
    )
    return [
        f"confirmed finding {item['key']} has no route. "
        f"Route it in a tidy slice, or record it in a standing program slice.{note}"
    ]


def tidy_run(record: TrackerRecord | None, by_id: dict[str, TrackerRecord]) -> int:
    """Count the tidy slices in a row that end at record, following blocked_by back."""
    run, seen = 0, set()
    while record is not None and is_tidy(record) and record.id not in seen:
        seen.add(record.id)
        run += 1
        record = next((by_id[b] for b in record.blocked_by if b in by_id and is_tidy(by_id[b])), None)
    return run


def cap_reasons(slice_id: str, by_id: dict[str, TrackerRecord]) -> list[str]:
    """Fail when the slice under check would be the third tidy slice in a row."""
    run = tidy_run(by_id.get(slice_id), by_id)
    if run <= TIDY_CAP:
        return []
    return [f"{slice_id} would be tidy slice {run} in a row. The gate allows {TIDY_CAP} tidy slices in a row."]


def check(attempt_text: str, slice_id: str, records: list[TrackerRecord]) -> list[str]:
    """Return the failure reasons of the gate for one slice. An empty list passes. Only a tidy slice after slice_id routes a key."""
    by_id = {record.id: record for record in records}
    reasons = cap_reasons(slice_id, by_id)
    for item in structure_items(attempt_text):
        if item["label"] == "confirmed":
            reasons.extend(item_reasons(item, slice_id, by_id))
    return reasons


def check_slice(plan_dir: Path, rubrics_dir: Path, slice_number: int) -> list[str]:
    """Run the gate for slice N of a plan, with its newest VALIDATE attempt and the tracker records."""
    attempt = agent_use.newest_attempt(rubrics_dir / "evidence", slice_number)
    if attempt is None:
        return [f"slice {slice_number} has no VALIDATE attempt file"]
    repo_root = plan_dir.parent.parent.parent
    plan = reader.plan_records(repo_root, plan_dir.name)
    row = next((r for r in plan.slices if reader.slice_row(r, plan_dir.name)["n"] == slice_number), None)
    if row is None:
        return [f"slice {slice_number} has no tracker record"]
    records, _ = reader.slice_records(repo_root)
    return check(attempt.read_text(encoding="utf-8"), row.id, records)
