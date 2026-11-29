"""Reference tests for the debt route of architect review mode (structure-tidy-step/E1, slice 9).

ADR-0051 decision 7 sends the debt findings of a structure review to the standing
program, codebase-quality-and-cohesion. Review Mode step 12 and the section
"Add the debt to the standing program" of references/structure-review.md carry
that route. The tests check structure and references only:

- the section names the `debt` judgment as its source,
- the section names AskUserQuestion for the engineer's confirmation,
- the section starts no build operation, in a code span,
- the section links ../../../shared/standing-program.md,
- the section runs tracker.py add-findings-epic,
- Review Mode step 12 names references/structure-review.md and shared/standing-program.md.

The goal.json keys and the design loader belong to standing-program.md, and
tests/test_standing_program_refs.py covers them. The tests never check the
wording of the prose. The blind review pass covers the behavior.

Run with: uv run pytest tests/test_structure_backlog_refs.py -q
"""
from __future__ import annotations

import os
import re
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
SKILL_MD = REPO_ROOT / "plugins" / "architect" / "skills" / "architecture" / "SKILL.md"
STRUCTURE_REVIEW = SKILL_MD.parent / "references" / "structure-review.md"
REFERENCE_NAME = "references/structure-review.md"
STANDING_PROGRAM_PATH = "shared/standing-program.md"
STANDING_LINK_TARGET = "../../../shared/standing-program.md"
HEADING_RE = re.compile(r"^(#{1,6}) (.*)$")
CODE_SPAN_RE = re.compile(r"`([^`\n]+)`")
MD_LINK_RE = re.compile(r"\[[^\]\n]*\]\(([^)\s]+)\)")
ADD_FINDINGS_CALL_RE = re.compile(r"tracker\.py\"?\s+add-findings-epic\b")
BUILD_OPERATIONS = ("seed-from-files", "claim-next", "claim-slice")


def _text(path: Path) -> str:
    assert path.is_file(), f"{path} does not exist"
    return path.read_text(encoding="utf-8")


def _heading_blocks(text: str, word: str) -> str:
    """Return each block whose heading names the word, in any case.

    A block runs from its heading to the next heading of the same level or
    higher. A line inside a code fence never starts or ends a block.
    """
    kept: list[str] = []
    depth: int | None = None
    fenced = False
    for line in text.splitlines():
        if line.lstrip().startswith("```"):
            fenced = not fenced
        match = None if fenced else HEADING_RE.match(line)
        if match and depth is not None and len(match.group(1)) <= depth:
            depth = None
        if match and depth is None and word.lower() in match.group(2).lower():
            depth = len(match.group(1))
        if depth is not None:
            kept.append(line)
    return "\n".join(kept)


def _has_code_token(text: str, token: str) -> bool:
    """Return True when a code span names the token as a whole word."""
    pattern = re.compile(rf"(?<![\w-]){re.escape(token)}(?![\w-])")
    return any(pattern.search(span) for span in CODE_SPAN_RE.findall(text))


def _standing_section() -> str:
    section = _heading_blocks(_text(STRUCTURE_REVIEW), "standing program")
    assert section, "structure-review.md has no heading that names the standing program"
    return section


def _step_block(text: str, number: int) -> str:
    """Return numbered item `number` and its indented lines, up to the next unindented text."""
    lines = text.splitlines()
    start = next((i for i, line in enumerate(lines) if line.startswith(f"{number}. ")), None)
    assert start is not None, f"Review Mode has no step {number}"
    end = start + 1
    while end < len(lines) and (not lines[end].strip() or lines[end].startswith(" ")):
        end += 1
    return "\n".join(lines[start:end])


def test_standing_section_names_the_debt_judgment_as_source():
    assert _has_code_token(_standing_section(), "debt"), (
        "the standing-program section does not name the `debt` judgment as the source of the epics"
    )


def test_standing_section_waits_for_the_engineer_before_it_writes():
    assert _has_code_token(_standing_section(), "AskUserQuestion"), (
        "the standing-program section does not name AskUserQuestion for the engineer's confirmation"
    )


def test_standing_section_starts_no_build():
    """A build operation counts only in a code span, so a plain-word mention passes."""
    section = _standing_section()
    named = [op for op in BUILD_OPERATIONS if _has_code_token(section, op)]
    assert not named, f"the standing-program section names build operations: {named}"


def test_standing_section_links_the_standing_program():
    targets = [t for t in MD_LINK_RE.findall(_standing_section()) if Path(t).name == "standing-program.md"]
    assert STANDING_LINK_TARGET in targets, (
        f"the standing-program section does not link {STANDING_LINK_TARGET}; its links to it are {targets}"
    )
    # The literal target must resolve to the plugin shared file, as the link text says.
    lexical = Path(os.path.normpath(STRUCTURE_REVIEW.parent / STANDING_LINK_TARGET))
    expected = REPO_ROOT / "plugins" / "architect" / "shared" / "standing-program.md"
    assert lexical == expected, f"{STANDING_LINK_TARGET} resolves to {lexical}, not to {expected}"


def test_standing_section_runs_add_findings_epic():
    assert ADD_FINDINGS_CALL_RE.search(_standing_section()), (
        "the standing-program section does not run tracker.py add-findings-epic"
    )


def test_review_step_12_routes_the_debt_to_the_standing_program():
    step = _step_block(_heading_blocks(_text(SKILL_MD), "architect review mode"), 12)
    assert REFERENCE_NAME in step, f"Review Mode step 12 does not name {REFERENCE_NAME}"
    assert STANDING_PROGRAM_PATH in step, (
        f"Review Mode step 12 does not name or link {STANDING_PROGRAM_PATH}"
    )
