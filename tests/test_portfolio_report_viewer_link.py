"""Slice 15 (portfolio-status E3): `shared/portfolio-report.md` gives the viewer link `#/portfolio/<name>`.

The procedure file is prose that an agent follows. These checks read its structure. They assert no
wording. The one literal that a check reads is the address `#/portfolio/<name>`, because the viewer
reads that address, and the placeholder `<name>`, which the procedure already uses for the folder name.

Run with: uv run pytest tests/test_portfolio_report_viewer_link.py -q
"""
from __future__ import annotations

import re

from _tracker_port_support import REPO_ROOT

PROCEDURE = REPO_ROOT / "shared" / "portfolio-report.md"
VIEWER_LINK = "#/portfolio/<name>"
STEP = re.compile(r"^(\d+)\.\s", re.MULTILINE)
REPORT_STEP = re.compile(r"portfolio_report\.py\s+<name>")


def _text() -> str:
    assert PROCEDURE.is_file(), "shared/portfolio-report.md does not exist"
    return PROCEDURE.read_text(encoding="utf-8")


def _steps() -> list[tuple[int, str]]:
    """Return (number, text) for each numbered step of the Steps section."""
    text = _text()
    start = text.index("## Steps") if "## Steps" in text else 0
    end = text.find("\n## ", start + 1)
    section = text[start : end if end >= 0 else len(text)]
    marks = list(STEP.finditer(section))
    return [(int(m.group(1)), section[m.start() : marks[i + 1].start() if i + 1 < len(marks) else len(section)]) for i, m in enumerate(marks)]


def _step_with(pattern: str) -> int:
    found = [number for number, body in _steps() if re.search(pattern, body)]
    assert found, f"no step of portfolio-report.md matches {pattern!r}"
    return found[0]


def test_the_portfolio_report_gives_the_viewer_link_in_a_numbered_step() -> None:
    holders = [number for number, body in _steps() if VIEWER_LINK in body]

    assert holders, f"no step of portfolio-report.md holds {VIEWER_LINK}"


def test_the_viewer_link_comes_after_the_step_that_prints_the_report() -> None:
    report = _step_with(REPORT_STEP.pattern)
    link = _step_with(re.escape(VIEWER_LINK))

    assert link > report, f"the link is step {link} and the report is step {report}"


def test_the_viewer_link_step_is_not_the_step_that_runs_a_command_of_the_evidence() -> None:
    link = _step_with(re.escape(VIEWER_LINK))
    evidence = _step_with(r"portfolio_report\.py\s+(?:--\S+\s+)*(evidence|integration)")

    assert link != evidence


def test_the_viewer_link_uses_the_name_of_the_portfolio_that_the_report_used() -> None:
    link_step = dict(_steps())[_step_with(re.escape(VIEWER_LINK))]
    address = link_step[link_step.index("#/portfolio/") :].split()[0].strip("`.,)")

    assert address == VIEWER_LINK, address
    assert re.fullmatch(r"#/portfolio/[^/]+", address.replace("<name>", "awams-pov"))


def test_the_numbered_steps_stay_in_one_unbroken_run_from_one() -> None:
    numbers = [number for number, _body in _steps()]

    assert numbers == list(range(1, len(numbers) + 1)), numbers
    assert _step_with(re.escape(VIEWER_LINK)) in numbers
