"""Turn the habit record and the structure record into flat findings of one shape.

A flat finding holds `type`, `family`, and `raw`. The join keys each flat finding next.
"""
from __future__ import annotations

DUPLICATED = "duplicated-code"


class SourceError(Exception):
    """An input record is incomplete, so the join cannot run."""


def _location(issue: dict) -> dict:
    """Return one member range of a duplicated-code group, from its jscpd details."""
    details = issue.get("details", {})
    return {"key": details.get("file", issue.get("key")),
            "start": details.get("startLine"), "end": details.get("endLine")}


def _cluster(group: dict) -> dict:
    """Return one flat finding for a whole duplicated-code group: its lines, its tokens, and its ranges."""
    details = group.get("details", {})
    locations = [_location(issue) for issue in group["issues"]]
    raw = {"lines": details.get("lines"), "tokens": details.get("tokens"), "locations": locations}
    return {"type": DUPLICATED, "family": "habit", "raw": raw}


def habit_findings(record: dict) -> list[dict]:
    """Return one flat finding for each issue of each habit smell group, and one for each duplicated-code group."""
    if record.get("available") is not True:
        raise SourceError("the habit record holds no run: available is not true")
    if record.get("run_complete") is not True:
        raise SourceError("the habit record is incomplete: run_complete is not true")
    flat: list[dict] = []
    for group in record.get("findings", []):
        if group["smell"] == DUPLICATED:
            if group.get("issues"):
                flat.append(_cluster(group))
            continue
        for issue in group.get("issues", []):
            flat.append({"type": group["smell"], "family": "habit", "raw": dict(issue["details"])})
    return flat


def structure_findings(record: dict) -> list[dict]:
    """Return one flat finding for each structure finding. Its raw value is the finding itself."""
    return [
        {"type": f"structure:{finding['signal']}", "family": "structure", "raw": finding}
        for finding in record.get("findings", [])
    ]
