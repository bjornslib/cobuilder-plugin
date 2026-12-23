"""Reference tests for slice 8 of review-findings-feedback (epic E3).

The backlog step of Architect review mode reads only findings whose checked
mark is `fix`. The "Propose a backlog design" section of structure-review.md
and step 12 of SKILL.md name the `gate` command and the joined findings
record. These tests check that every command the two name exists in the CLI
parser, read from the parser and never from a fixed list, and that every
record file they name is a file the real commands write: `join` writes the
record and `gate` rewrites it with the effective marks. They test references
and structure, never a phrase of prose.

Run with: uv run pytest tests/test_review_findings_backlog_refs.py -q
"""
from __future__ import annotations

import re
from pathlib import Path

from _review_findings_gate_support import entry, joined, marks_file, run_gate
from test_review_findings_refs import (INTO_RE, NAMED_RE, OUT_RE,
                                       _named_record_files, _parser_commands)
from test_structure_backlog_refs import (SKILL_MD, STRUCTURE_REVIEW,
                                         _heading_blocks, _step_block, _text)

RECORD_FILE = "review-findings.json"
# A code span names a command when it holds exactly a command name.
CODE_SPAN_RE = re.compile(r"`([^`\n]+)`")
# The marks file is not a record file: a person writes it, no command writes it.
MARKS_ARG_RE = re.compile(r"--marks\s+\S*?([A-Za-z0-9_.-]+\.json)")
MARKS_FILE_RE = re.compile(r"review-marks[A-Za-z0-9_.-]*\.json")


def _backlog_section() -> str:
    """The "Propose a backlog design" block of structure-review.md."""
    return _heading_blocks(_text(STRUCTURE_REVIEW), "backlog")


def _review_step_12() -> str:
    """Step 12 of the Architect review mode section of SKILL.md."""
    return _step_block(_heading_blocks(_text(SKILL_MD), "architect review mode"), 12)


def _named_commands(text: str) -> set[str]:
    """The review_findings.py commands the text names.

    A command counts when the prose invokes `review_findings.py <command>`, or
    when a code span holds exactly a command name the CLI parser holds.
    """
    commands = set(NAMED_RE.findall(text))
    parser = _parser_commands()
    commands |= {span.strip() for span in CODE_SPAN_RE.findall(text)
                 if span.strip() in parser}
    return commands


def _record_files(text: str) -> set[str]:
    """The record files the text names, minus the marks file.

    A record file is a JSON file name on a line that names the review record
    directory or a review_findings.py command. The marks file stays out: the
    gate reads it, and no command writes it.
    """
    named = _named_record_files(text)
    return named - set(MARKS_ARG_RE.findall(text)) - set(MARKS_FILE_RE.findall(text))


def _written_record_files(tmp_path: Path) -> set[str]:
    """The record files the real commands write on a temporary git repo.

    `join` writes the joined findings record and `gate` rewrites that record
    with the effective marks. Add every --out and --into target the backlog
    section's command lines name.
    """
    _root, record_path, record = joined(tmp_path)
    written = {record_path.name}
    first = record["findings"][0]
    marks = marks_file(tmp_path, {first["key"]: entry("fix", first["file_sha"])},
                       record["commit"])
    before = record_path.read_bytes()
    proc = run_gate(record_path, marks)
    assert proc.returncode == 0, proc.stderr
    assert record_path.read_bytes() != before, "the gate did not rewrite the record file"
    section = _backlog_section()
    written |= set(OUT_RE.findall(section)) | set(INTO_RE.findall(section))
    return written


# ---- The backlog section of structure-review.md ----


def test_backlog_section_names_the_gate_command():
    named = _named_commands(_backlog_section())
    assert "gate" in named, (
        "the backlog section of structure-review.md does not name the gate command; "
        f"it names {sorted(named)}"
    )


def test_every_command_the_backlog_section_names_exists_in_the_parser():
    named = _named_commands(_backlog_section())
    assert named, "the backlog section names no review_findings.py command"
    commands = _parser_commands()
    assert named <= commands, (
        "the backlog section names commands the CLI parser lacks: "
        f"{sorted(named - commands)}"
    )


def test_backlog_section_names_the_record_file():
    named = _record_files(_backlog_section())
    assert RECORD_FILE in named, (
        "the backlog section does not name the joined findings record; "
        f"it names {sorted(named)}"
    )


def test_the_record_files_the_backlog_section_names_are_written_by_commands(tmp_path):
    named = _record_files(_backlog_section())
    assert named, "the backlog section names no record file"
    written = _written_record_files(tmp_path)
    unwritten = named - written
    assert not unwritten, (
        "the backlog section names record files no command writes: "
        f"{sorted(unwritten)}"
    )


# ---- Step 12 of SKILL.md ----


def test_review_step_12_names_the_gate_command():
    named = _named_commands(_review_step_12())
    assert "gate" in named, (
        "Architect review mode step 12 does not name the gate command; "
        f"it names {sorted(named)}"
    )