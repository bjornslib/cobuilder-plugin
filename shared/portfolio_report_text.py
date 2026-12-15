"""Print the portfolio entity as the text report."""
from __future__ import annotations

from slice_state_rule import SLICE_STATES

COLUMNS = (*SLICE_STATES[1:], "cut")


def _headline(totals: dict) -> str:
    counted = [f"{totals[state]} {state}" for state in COLUMNS if state != "cut"]
    merged = f"{totals['merged']} of {totals['total']} slices merged"
    return ", ".join([merged, *counted[1:]]) + f", and {totals['cut']} cut outside the total"


def _hours(value: float | None) -> str:
    return "unknown" if value is None else f"{value:g}"


def _score_line(score: dict) -> str:
    if score["lowest"] is None:
        held = "mean unknown, lowest unknown"
    else:
        held = f"mean {score['mean']:.2f}, lowest {score['lowest']:.2f} in {score['lowest_slice']}"
    return f"Score: {held}, {score['unscored']} unscored, {score['escalated']} escalated"


def _hours_line(hours: dict) -> str:
    return (
        f"Hours: human {_hours(hours['human'])}, AI {_hours(hours['ai'])}, "
        f"known for {hours['known']} of {hours['closed']} closed slices"
    )


def _row(cells: list[object]) -> str:
    return "| " + " | ".join(str(cell) for cell in cells) + " |"


def _table(members: list[dict], first: str) -> list[str]:
    head = [first, "Stage", *COLUMNS]
    lines = [_row(head), _row(["---"] * len(head))]
    for member in members:
        lines.append(_row([member["program"], member["stage"] or "none", *(member["slices"][s] for s in COLUMNS)]))
    return lines


def _drift_line(drift: dict) -> str:
    """A behind line has the derived state `integrated`. A table drift line never has it."""
    if drift["derived"] == "integrated":
        said = f"reads {drift['derived']} in the branch, but the tracker holds {drift['table_says']}"
    else:
        said = f"reads {drift['derived']} in the tracker, but the State cell holds {drift['table_says']}"
    return f"- {drift['id']} {said}. Repair: {drift['repair']}"


def render_report(entity: dict) -> str:
    """The text report: the title, the evidence, the headline, one row for each member, the drift, then the score and hours lines."""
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
        lines += [_drift_line(d) for d in entity["drift"]]
    if "score" in entity and "hours" in entity:
        lines += ["", _score_line(entity["score"]), _hours_line(entity["hours"])]
    if entity.get("unmatched_pull_requests"):
        lines += ["", "## Unmatched pull requests", ""]
        lines += [f"- #{p['number']} {p['headRefName']} merged {p['mergedAt']}" for p in entity["unmatched_pull_requests"]]
    if entity.get("warnings"):
        lines += ["", "## Warnings", "", *(f"- warning: {warning}" for warning in entity["warnings"])]
    return "\n".join(lines) + "\n"
