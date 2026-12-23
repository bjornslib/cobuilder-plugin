"""Reference tests for slice 6 of review-findings-feedback (epic E2).

Architect review mode steps 11 and 12 run `scan`, `join`, and `render`, the
template holds the marker pair once, and the skill holds a judgment-file
example. The tests read the command names from the CLI parser and the record
file names from the prose, checking structure, never a phrase of prose.

Run with: uv run pytest tests/test_review_findings_refs.py -q
"""
from __future__ import annotations

import argparse
import importlib.util
import re
import sys
from pathlib import Path

from _review_findings_judgment_file_refs_support import judgment_file_blocks, join_with_judgments, put_keys
from _review_findings_render_support import BEGIN, END, make_report, run_render
from _review_findings_scan_support import full_payload, run_join, run_scan, sample_repo, stubbed_path
from _review_findings_support import load_record, write_json
from test_habit_smells_integration import review_mode

REPO_ROOT = Path(__file__).resolve().parents[1]
SHARED = REPO_ROOT / "shared"
REVIEW_FINDINGS = SHARED / "review_findings.py"
SKILL = REPO_ROOT / "plugins" / "architect" / "skills" / "architecture" / "SKILL.md"
TEMPLATE = (REPO_ROOT / "plugins" / "architect" / "skills" / "architecture"
            / "references" / "reports" / "architecture-review-TECHNICAL-TEMPLATE.html")

# The command token that follows a review_findings.py invocation in the prose.
NAMED_RE = re.compile(r"review_findings\.py[\"']?\s+([A-Za-z]+)")
JSON_RE = re.compile(r"[A-Za-z0-9_-]+\.json")
OUT_RE = re.compile(r"--out\s+\S*?([A-Za-z0-9_-]+\.json)")
INTO_RE = re.compile(r"--into\s+\S*?([A-Za-z0-9_.-]+\.html)")
UV_RUN_RE = re.compile(r"uv run[^\n`]*?shared/([A-Za-z0-9_]+\.py)")
REVIEW_DIR = "docs/architecture/review/"


def _skill_text() -> str:
    return review_mode()


def _named_commands() -> set[str]:
    """The review_findings.py commands the review-mode prose names."""
    return set(NAMED_RE.findall(_skill_text()))


def _parser_commands() -> set[str]:
    """The subcommand names the CLI parser holds. Read from the parser, never a fixed list."""
    sys.path.insert(0, str(SHARED))
    spec = importlib.util.spec_from_file_location("review_findings_cli", REVIEW_FINDINGS)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    commands: set[str] = set()
    for action in module._parser()._actions:
        if isinstance(action, argparse._SubParsersAction):
            commands = set(action.choices)
    return commands


def _named_record_files(text: str) -> set[str]:
    """The record files the review-mode prose names.

    A record file is a JSON file name on a line that names the review record
    directory or a review_findings.py command. A design goal file on its own
    line is not a review record file.
    """
    lines = [line for line in text.splitlines() if REVIEW_DIR in line or "review_findings.py" in line]
    return set(JSON_RE.findall("\n".join(lines)))


def _written_by_commands(tmp_path: Path, named: set[str]) -> set[str]:
    """The record files the named commands write.

    Run the real pipeline on a temporary repo: `scan` writes its record,
    `join` writes the joined record, and `render` writes into a report. Then
    add every file the prose command lines name as an --out or --into target,
    and every named record file a script the prose names writes.
    """
    root = sample_repo(tmp_path)
    scan_proc, scan_out, _ = run_scan(root, tmp_path / "scan", stubbed_path(full_payload(), tmp_path / "stub"))
    assert scan_proc.returncode == 0, scan_proc.stderr
    join_proc, join_out = run_join(root, scan_out, tmp_path / "join")
    assert join_proc.returncode == 0, join_proc.stderr
    report = make_report(tmp_path, name="technical.html")
    render_proc = run_render(join_out, report)
    assert render_proc.returncode == 0, render_proc.stderr

    text = _skill_text()
    written = {scan_out.name, join_out.name}
    written |= set(OUT_RE.findall(text)) | set(INTO_RE.findall(text))
    for script in set(UV_RUN_RE.findall(text)):
        source = (SHARED / script).read_text(encoding="utf-8")
        written |= {name for name in named if name in source}
    return written


# ---- The commands the skill names ----


def test_skill_names_the_scan_join_and_render_commands():
    named = _named_commands()
    assert {"scan", "join", "render"} <= named, (
        f"Architect review mode does not run scan, join, and render; names {sorted(named)}"
    )


def test_every_command_skill_names_exists_in_the_parser():
    named = _named_commands()
    assert named, "Architect review mode names no review_findings.py command"
    commands = _parser_commands()
    assert named <= commands, (
        f"Architect review mode names commands the parser lacks: {sorted(named - commands)}"
    )


def test_render_runs_with_an_into_target():
    assert "--into" in _skill_text(), "Architect review mode does not give render a --into target"


# ---- The record files the skill names ----


def test_the_commands_write_the_record_files_skill_names(tmp_path):
    named = _named_record_files(_skill_text())
    written = _written_by_commands(tmp_path, named)
    unnamed = written - named
    assert not unnamed, (
        f"commands write record files Architect review mode does not name: {sorted(unnamed)}"
    )


def test_every_record_file_skill_names_is_written_by_a_command(tmp_path):
    named = _named_record_files(_skill_text())
    written = _written_by_commands(tmp_path, named)
    unwritten = named - written
    assert not unwritten, (
        f"Architect review mode names record files no command writes: {sorted(unwritten)}"
    )


# ---- The technical report template ----


def test_template_holds_the_marker_pair_exactly_once():
    text = TEMPLATE.read_text(encoding="utf-8")
    assert text.count(BEGIN) == 1, f"the template holds {text.count(BEGIN)} begin markers, want 1"
    assert text.count(END) == 1, f"the template holds {text.count(END)} end markers, want 1"
    assert text.index(BEGIN) < text.index(END), "the begin marker sits after the end marker"


# ---- The judgment file example of the skill ----


def test_skill_holds_a_fenced_json_example_of_a_judgment_file():
    blocks = judgment_file_blocks()
    assert blocks, "SKILL.md holds no fenced json example of a judgment file"
    for entry in blocks[0]["findings"]:
        assert isinstance(entry, dict), f"a judgment example entry is not an object: {entry!r}"
        assert isinstance(entry.get("judgment"), dict), f"the entry {entry.get('key')!r} holds no judgment"
        assert isinstance(entry.get("key"), str) and entry.get("key") and "type" in entry and "raw" in entry, (
            f"the entry {entry!r} holds no non-empty key beside a type and a raw value; the join matches by key")


def test_the_judgment_example_joins_by_key_and_sets_each_judgment(tmp_path):
    blocks = judgment_file_blocks()
    assert blocks, "SKILL.md holds no fenced json example of a judgment file"
    root = sample_repo(tmp_path)
    scan_proc, scan_out, _ = run_scan(root, tmp_path / "scan", stubbed_path(full_payload(), tmp_path / "stub"))
    assert scan_proc.returncode == 0, scan_proc.stderr
    join_dir = tmp_path / "join"
    join_proc, record_path = run_join(root, scan_out, join_dir)
    assert join_proc.returncode == 0, join_proc.stderr
    data = blocks[0]
    put_keys(data, load_record(record_path)["findings"])
    judgment_file = write_json(tmp_path / "judgment-file.json", data)
    out = tmp_path / "joined" / "review-findings.json"
    out.parent.mkdir(parents=True)
    proc = join_with_judgments(root, scan_out, join_dir / "structure-findings.json", judgment_file, out)
    assert proc.returncode == 0, proc.stderr

    joined = load_record(out)
    by_key = {finding["key"]: finding for finding in joined["findings"]}
    for entry in data["findings"]:
        finding = by_key.get(entry["key"])
        assert finding is not None, f"the joined record holds no finding for the key {entry['key']!r}"
        judgment = entry["judgment"]
        expected = judgment.get("value", judgment.get("judgment"))
        assert finding["judgment"]["value"] == expected, (
            f"the finding {entry['key']!r} holds judgment {finding['judgment']['value']!r}, want {expected!r}")


# ---- The habit-hooks step survives the new steps ----


def test_review_mode_still_runs_habit_smells_with_branch():
    text = _skill_text()
    assert "habit_smells.py" in text, "Architect review mode no longer runs habit_smells.py"
    assert "--branch" in text, "Architect review mode no longer passes --branch"
