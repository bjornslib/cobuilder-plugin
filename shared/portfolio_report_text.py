"""Print the portfolio entity as the text report."""
from __future__ import annotations

from slice_state_rule import SLICE_STATES

COLUMNS = (*SLICE_STATES[1:], "cut")


def _headline(totals: dict) -> str:
    counted = [f"{totals[state]} {state}" for state in COLUMNS if state != "cut"]
    merged = f"{totals['merged']} of {totals['total']} slices merged"
    return ", ".join([merged, *counted[1:]]) + f", and {totals['cut']} cut outside the total"


def _row(cells: list[object]) -> str:
    return "| " + " | ".join(str(cell) for cell in cells) + " |"


def _table(members: list[dict], first: str) -> list[str]:
    head = [first, "Stage", *COLUMNS]
    lines = [_row(head), _row(["---"] * len(head))]
    for member in members:
        lines.append(_row([member["program"], member["stage"] or "none", *(member["slices"][s] for s in COLUMNS)]))
    return lines


def render_report(entity: dict) -> str:
    """The text report: the title, the evidence, the headline, and one row for each member."""
    evidence = entity["evidence"]
    lines = [f"# {entity['title']} ({entity['name']})", "", f"Outcome: {entity['outcome']}"]
    lines.append(f"Evidence: tracker {evidence['tracker']}, merged pull requests {evidence['merged_pull_requests'] or 'none'}")
    lines += ["", _headline(entity["totals"]["slices"]), ""]
    counted = [m for m in entity["members"] if m["left"] is None]
    left = [m for m in entity["members"] if m["left"] is not None]
    lines += ["## Members", "", *_table(counted, "Member")]
    if left:
        lines += ["", "## Left", ""]
        lines += [_row([m["program"], f"left {m['left']['date']}: {m['left']['reason']}"]) for m in left]
    held = evidence.get("integration")
    if held:
        lines += ["", f"Integration branch {held['branch']}: {held['merge_commits']} merge commits, {held['matched_slices']} slices matched"]
    if entity.get("drift"):
        lines += ["", "## Drift", ""]
        lines += [f"- {d['id']} reads {d['derived']} in the branch and {d['table_says']} in the tracker. Repair: {d['repair']}" for d in entity["drift"]]
    if entity.get("unmatched_pull_requests"):
        lines += ["", "## Unmatched pull requests", ""]
        lines += [f"- #{p['number']} {p['headRefName']} merged {p['mergedAt']}" for p in entity["unmatched_pull_requests"]]
    if entity.get("warnings"):
        lines += ["", "## Warnings", "", *(f"- warning: {warning}" for warning in entity["warnings"])]
    return "\n".join(lines) + "\n"
