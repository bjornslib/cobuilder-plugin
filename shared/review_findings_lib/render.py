"""The finding type blocks and the marker pair of the rendered report."""
from __future__ import annotations

from html import escape
from pathlib import Path

from . import rows

EXAMPLES = 3
BEGIN = "<!-- review-findings:begin -->"
END = "<!-- review-findings:end -->"
JUDGMENT_ORDER = {"debt": 0, "accepted": 1, "false": 2, "unjudged": 3}
CONFIDENCE_RANK = {"high": 0, "medium": 1, "low": 2}


class RenderError(Exception):
    """The report holds no marker pair, or more than one."""


def _path_of(finding: dict) -> str:
    raw = finding.get("raw") or {}
    return str(raw.get("file") or raw.get("path") or finding["key"])


def _confidence_rank(finding: dict) -> int:
    """Return the rank of the confidence of a finding: high, medium, low, then the rest."""
    value = str((finding.get("judgment") or {}).get("confidence") or "")
    return CONFIDENCE_RANK.get(value, len(CONFIDENCE_RANK))


def _example_order(finding: dict) -> tuple:
    judgment = rows.judgment_of(finding)
    return (JUDGMENT_ORDER.get(judgment, 9), _confidence_rank(finding), str(finding["key"]))


def _list_order(finding: dict) -> tuple:
    return (JUDGMENT_ORDER.get(rows.judgment_of(finding), 9), str(finding["key"]))


def examples(findings: list[dict]) -> list[dict]:
    """Return up to EXAMPLES findings: one per path first, then the rest in judgment order."""
    ordered = sorted(findings, key=_example_order)
    picked: list[dict] = []
    seen: set[str] = set()
    for finding in ordered:
        if len(picked) == EXAMPLES:
            break
        path = _path_of(finding)
        if path not in seen:
            picked.append(finding)
            seen.add(path)
    for finding in ordered:
        if len(picked) == EXAMPLES:
            break
        if finding not in picked:
            picked.append(finding)
    return picked


def _group_by_type(findings: list[dict]) -> dict[str, list[dict]]:
    grouped: dict[str, list[dict]] = {}
    for finding in findings:
        grouped.setdefault(str(finding["type"]), []).append(finding)
    return grouped


def _mix(items: list[dict]) -> str:
    counts: dict[str, int] = {}
    for item in items:
        value = rows.judgment_of(item)
        counts[value] = counts.get(value, 0) + 1
    return ", ".join(f"{value}: {counts[value]}" for value in sorted(counts))


def _row(finding: dict, suffix: str) -> str:
    # Each copy of a key holds its own radio group name, so both copies show the mark.
    return rows.row(finding, f"mark-{finding['key']}-{suffix}")


def block(kind: str, findings: list[dict]) -> str:
    """Return the HTML section of one finding type: its counts, its examples, its closed list."""
    items = sorted(findings, key=_list_order)
    head = (
        f'<section data-type="{escape(kind)}" data-family="{escape(str(items[0]["family"]))}" '
        f'data-count="{len(items)}">'
        f'<h3>{escape(kind)} <span class="rf-count">{len(items)}</span></h3>'
        f'<p class="rf-mix">{escape(_mix(items))}</p>'
    )
    shown = "".join(_row(finding, "example") for finding in examples(items))
    listed = "".join(_row(finding, "list") for finding in items)
    return f"{head}{shown}<details><summary>All {len(items)}</summary>{listed}</details></section>"


def _inline(name: str) -> str:
    """Return the text of a file beside render.py. A missing file fails loudly."""
    return Path(__file__).with_name(name).read_text(encoding="utf-8")


def fragment(record: dict, record_name: str) -> str:
    """Return the HTML fragment: one root with every type block, the Copy button, and the text box."""
    findings = record.get("findings") or []
    blocks = "".join(block(kind, items) for kind, items in sorted(_group_by_type(findings).items()))
    commit = escape(str(record.get("commit") or ""))
    return (
        f'<div id="review-findings" data-record="{escape(record_name)}" data-record-commit="{commit}">'
        f'<style>{_inline("page.css")}</style><script>{_inline("page.js")}</script>'
        f"{blocks}"
        f'<button type="button" class="rf-copy">Copy marks</button>'
        f'<textarea hidden rows="8" cols="80"></textarea></div>'
    )


def render_into(report: str, record: dict, record_name: str) -> str:
    """Return the report with the fragment between its marker pair, in place of the old fragment."""
    if report.count(BEGIN) != 1 or report.count(END) != 1:
        raise RenderError("the report must hold the marker pair exactly once")
    begin = report.index(BEGIN) + len(BEGIN)
    end = report.index(END)
    if begin > end:
        raise RenderError("the report marker pair is out of order")
    return report[:begin] + "\n" + fragment(record, record_name) + "\n" + report[end:]
