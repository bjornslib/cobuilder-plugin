"""The view lines of a status file, written from the program envelope.

The envelope holds `gate_view_<n>` for a gate with a view link. The line directly
under the gate line, or under a Gate 4 sub-line, then reads `view: <url>`.
"""

from __future__ import annotations

from gate_status import GATE4_SUBSTEP_RE, GATE_LINE_RE, VIEW_LINE_RE


def with_view_lines(text: str, gates: dict) -> str:
    """Set the view line under each gate line whose envelope key holds a value.

    A gate with no value keeps its lines. An existing view line is replaced, and an
    absent one is inserted. The text of every other line stays as it was.
    """
    lines = text.splitlines(keepends=True)
    out: list[str] = []
    skip_next = False
    for index, line in enumerate(lines):
        if skip_next:
            skip_next = False
            continue
        out.append(line)
        url = _view_url(line, gates)
        if url is None:
            continue
        body = line.rstrip("\r\n")
        eol = line[len(body) :]
        view = f"{body[: len(body) - len(body.lstrip())]}  view: {url}"
        following = lines[index + 1] if index + 1 < len(lines) else None
        if following is not None and VIEW_LINE_RE.match(following.rstrip("\r\n")):
            skip_next = True
            view += following[len(following.rstrip("\r\n")) :]
        elif following is None and not eol:
            out[-1] = line + "\n"
        else:
            view += eol
        out.append(view)
    return "".join(out)


def _view_url(line: str, gates: dict) -> str | None:
    body = line.rstrip("\r\n")
    gate = GATE_LINE_RE.match(body)
    if gate is not None:
        key = gate.group(1)
    else:
        step = GATE4_SUBSTEP_RE.match(body.strip())
        if step is None:
            return None
        key = step.group(1)
    url = str(gates.get(f"gate_view_{key}") or "")
    return url or None
