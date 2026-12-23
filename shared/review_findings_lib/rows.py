"""The HTML of one finding row: its marks, its text, and the checked recommended mark."""
from __future__ import annotations

from html import escape

RECOMMENDED_MARK = {"debt": "fix", "false": "drop", "accepted": "drop", "unjudged": "undecided"}
MARK_VALUES = ("fix", "drop", "undecided")
UNJUDGED = "unjudged"


def judgment_of(finding: dict) -> str:
    """Return the judgment value of a finding, or UNJUDGED when it is absent or unknown."""
    value = (finding.get("judgment") or {}).get("value")
    return str(value) if isinstance(value, str) and value in RECOMMENDED_MARK else UNJUDGED


def _location(finding: dict) -> str:
    raw = finding.get("raw") or {}
    path = raw.get("file") or raw.get("path") or ""
    line = raw.get("line")
    return f"{path}:{line}" if line else str(path)


def _message(finding: dict) -> str:
    raw = finding.get("raw") or {}
    return str(raw.get("message") or raw.get("signal") or raw.get("key") or "")


def _reason(finding: dict) -> str:
    return str((finding.get("judgment") or {}).get("reason") or "")


def _radios(finding: dict, name: str) -> str:
    recommended = RECOMMENDED_MARK[judgment_of(finding)]
    safe = escape(name)
    return "".join(
        f'<label><input type="radio" name="{safe}" value="{value}"'
        f'{" checked" if value == recommended else ""}> {value}</label>'
        for value in MARK_VALUES
    )


def row(finding: dict, name: str) -> str:
    """Return the HTML of one finding row. Its radio group starts at the recommended mark."""
    judgment = judgment_of(finding)
    recommended = RECOMMENDED_MARK[judgment]
    reason = _reason(finding)
    parts = [
        f'<div class="rf-row" data-key="{escape(str(finding["key"]))}" ',
        f'data-judgment="{escape(judgment)}" data-recommended="{recommended}" ',
        f'data-file-sha="{escape(str(finding.get("file_sha") or ""))}">',
        f'<span class="rf-where">{escape(_location(finding))}</span> ',
        f'<span class="rf-message">{escape(_message(finding))}</span> ',
        f'<span class="rf-judgment">{escape(judgment)}</span>',
    ]
    if reason:
        parts.append(f' <span class="rf-reason">{escape(reason)}</span>')
    parts.append(f' <span class="rf-recommended">{recommended}</span> {_radios(finding, name)}</div>')
    return "".join(parts)
