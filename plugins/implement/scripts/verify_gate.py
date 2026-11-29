#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# dependencies = ["pyyaml>=6,<7"]
# ///
"""Verify Gate 2b and Gate 4 of an implement plan. Read-only, no side effects.

Gate 2b is the conditional interaction-design gate. It is its own tracked
line in 00-status.md, ahead of Gate 3. This script checks it so a session
cannot reach a slice while the interaction design is missing.

Gate 4 has three sub-steps, and this script checks all three so a status
file cannot claim the whole gate while one sub-step never ran:

Artifact key names (stable, used in --json output):
  2b:
    interaction.file    - <plan>/interaction-design.md exists. "missing"
                         when the file is absent. The whole group is "n/a"
                         when the 2b line is absent or reads n/a, because
                         the gate never applied.
    interaction.sections - "ok" when the file carries all eight required
                         section headers. "incomplete:<missing,...>" when
                         some are absent, naming every absent heading.
    ui_spec.file        - <plan>/ui-spec.jsonc exists. "incomplete" when
                         the file is absent.
    interaction.approved - "ok" when 00-status.md records 2b as APPROVED.
                         "n/a" when the line is absent or reads n/a.
                         "pending" otherwise.
  4a:
    slices.file       - <plan>/04-slices.md exists
    slices.count      - number of slice rows parsed from the table.
                         "zero" when the file exists but no slice row parses.
  4b (nested under "epics"."<epic-id>", one entry per epic with more than
      one slice in 04-slices.md — a single-slice epic needs no design and
      is not listed here):
    design.file        - <plan>/epic-<epic-id>-design.md exists
    design.sections     - "ok" when the file carries all six required
                         section headers. "incomplete:<missing,...>" when
                         some are absent. "missing" when the file itself
                         is absent.
    design.approved     - "ok" when 00-status.md records 4b as APPROVED
                         for this plan. "n/a" is never used here — an
                         epic in this table by definition carries more
                         than one slice, so 4b is required. "pending"
                         otherwise.
  4c:
    rubrics.dir        - .cobuilder/rubrics/<slug> exists
    rubrics.count      - number of slice-N.md files found there
    rubrics.per_slice  - "ok" when every slice number from 04-slices.md has
                         a matching rubric file. "missing:<n,...>" names the
                         slice numbers with no rubric.

  links (ADR-0032, keyed "gate.<n>", one per top-level Gate line in
      00-status.md):
    gate.<n>           - "ok" when an APPROVED line dated on or after
                         2026-09-28 has a "view:" line directly under it,
                         indented. "missing" when such a gate line has no
                         view line. "n/a" when the line is
                         dated before 2026-09-28, is not APPROVED, or has no
                         viewer page.
    Rule for sub-lines and gates with no page: the check reads top-level
    "- Gate N" lines only. The 4a, 4b, and 4c sub-lines are not checked.
    The Gate 4 line carries the one link, to the epics page, and that page
    shows the slice plan and the epic designs. Gate 2b has no page (the
    user gets the file path), so gate.2b is always "n/a". Gate 4c has no
    page either, and as a sub-line it is not checked.

Exit 0 iff every key above is "ok" or "n/a" (slices.count and rubrics.count
pass when they are a positive integer, not literally the word "ok").

With --slice <N>, the script runs only the agent-use check of slice N
(agent_use.py), then the structure gate (structure_gate.py). It prints ok or
the reasons, and it exits 0 or 1.

Usage:
    uv run verify_gate.py --plan docs/plans/<slug>
    uv run verify_gate.py --plan docs/plans/<slug> --rubrics-dir .cobuilder/rubrics/<slug>
    uv run verify_gate.py --plan docs/plans/<slug> --json
    uv run verify_gate.py --plan docs/plans/<slug> --slice <N>
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "shared"))
import slice_table  # noqa: E402
from tracker_port import reader  # noqa: E402
import agent_use  # noqa: E402
import gate_status  # noqa: E402
import structure_gate  # noqa: E402

# The 04-slices.md table format (see plugins/implement/skills/
# implement/SKILL.md, Gate 4a):
#
#   | # | Epic | Slice | Ends with | Score | State |
#   |---|---|---|---|---|---|
#   | | **`plugin-split/E1` — <epic name>.** <prose> | | | | |
#   | 4 | `plugin-split/E1` | <slice name> | <ends with> | 1.00 | completed |
#
# An epic-header row has an empty "#" cell and a bolded, backticked scoped
# epic id in the "Epic" cell. A slice row has an integer "#" and the same
# scoped id, un-bolded, in the "Epic" cell. shared/slice_table.py owns the
# parser for this table, shared by this script, shared/build_index.py, and
# plugins/artifact/scripts/build_builds_view.py.

REQUIRED_DESIGN_SECTIONS = [
    "## Scope and Intent",
    "## Files Touched",
    "## Types & Signatures",
    "## Slice Decomposition",
    "## Test Plan",
    "## Risks & Open Questions",
]

# The eight headings a filled interaction-design.md must carry. This list
# matches plugins/implement/skills/design-to-code/templates/
# interaction-design.md, which holds twelve sections of which eight are
# required. Keep the two lists in step by hand.
REQUIRED_INTERACTION_SECTIONS = [
    "## 2. Information Architecture",
    "### 2.3 Declared Defaults",
    "### 3.2 Component States",
    "### 3.3 Visibility Gating",
    "### 4.1 Transition Table",
    "### 4.2 Timing Tokens",
    "### 11.2 Hit Targets",
    "### 11.3 Scroll Ownership",
]


def parse_slices(text: str) -> tuple[list[dict], list[str], list[str]]:
    """Return (slice rows, epic ids seen as headers, unparsed lines) from 04-slices.md.

    A slice row that does not match either pattern is silently skipped, the
    same way shared/build_index.py skips prose and separator rows. Never
    guesses at an epic id it cannot parse cleanly — an unparsed row is
    absent from the result, not resolved by a heuristic.
    """
    parsed = slice_table.parse_table(text)
    slices = [
        {"n": row.n, "epic_id": row.epic_id, "name": row.name}
        for row in parsed.rows
    ]
    return slices, parsed.header_epic_ids, parsed.unparsed


def check_interaction_sections(text: str) -> str:
    missing = [s for s in REQUIRED_INTERACTION_SECTIONS if s not in text]
    return "ok" if not missing else "incomplete:" + ",".join(missing)


# Shown when the tracker holds no approval for a gate. A store other than
# docs/plans never reads 00-status.md, so the gate has no text to read.
NOT_HELD = "not held by the tracker"


def status_line_value(status_text: str | None, pattern: re.Pattern[str]) -> str | None:
    """Return the approval text of the first status line that matches."""
    if status_text is None:
        return None
    for line in status_text.splitlines():
        match = pattern.match(line)
        if match:
            return match.group(1).strip()
    return None


def approval_word(value: str) -> str:
    """Map an approval text to "ok", "n/a", or "pending"."""
    if value.upper().startswith("APPROVED"):
        return "ok"
    if value.lower().startswith("n/a"):
        return "n/a"
    return "pending"


def gate_approval(
    records: reader.PlanRecords | None,
    status_text: str | None,
    line: tuple[re.Pattern[str], str],
    absent: str,
    unrecorded: str = NOT_HELD,
) -> str:
    """Return the approval state of one gate.

    `line` holds the status-line pattern and the envelope key of the gate.
    Under a store other than docs/plans, the program envelope holds the state,
    and `unrecorded` applies when the envelope has no key for the gate.
    Under docs/plans, the status line holds it, and `absent` applies when no
    line matches.
    """
    pattern, key = line
    if records is not None and not records.from_files:
        if records.program is None or key not in records.program.envelope:
            return unrecorded
        return approval_word(str(records.program.envelope[key]))
    value = status_line_value(status_text, pattern)
    return absent if value is None else approval_word(value)


def check_2b_status(status_text: str | None, records: reader.PlanRecords | None = None) -> str:
    """Return "ok", "n/a", or "pending" for the 2b line.

    No 2b line at all returns "n/a". The gate is newer than those status
    files, so silence means the gate did not exist. This choice keeps
    docs/plans/cobuilder-family and docs/plans/gate-doc-surfacing passing.
    A 2b line that is present and unapproved returns "pending".
    """
    return gate_approval(records, status_text, (gate_status.STATUS_2B_RE, "gate2b"), "n/a", unrecorded="n/a")


def check_2b(plan_dir: Path, status_text: str | None, records: reader.PlanRecords | None = None) -> dict[str, str]:
    """Return the four Gate 2b keys.

    When the 2b line is absent or reads n/a, the gate never applied, so
    every key is "n/a" and no artifact is required. Otherwise the three
    artifacts are checked and the approval state is reported.
    """
    approved = check_2b_status(status_text, records)
    if approved == "n/a":
        return {
            "interaction.file": "n/a",
            "interaction.sections": "n/a",
            "ui_spec.file": "n/a",
            "interaction.approved": "n/a",
        }

    results: dict[str, str] = {}
    interaction_path = plan_dir / "interaction-design.md"
    if interaction_path.exists():
        results["interaction.file"] = "ok"
        results["interaction.sections"] = check_interaction_sections(interaction_path.read_text())
    else:
        results["interaction.file"] = "missing"
        results["interaction.sections"] = "n/a"
    results["ui_spec.file"] = "ok" if (plan_dir / "ui-spec.jsonc").exists() else "incomplete"
    results["interaction.approved"] = approved
    return results


def check_4a(plan_dir: Path, records: reader.PlanRecords | None = None) -> tuple[dict[str, str], list[dict]]:
    """Return the 4a results and the slice rows, read through the tracker port.

    Rows the port cannot read stop the gate with exit 1, and each reason goes
    to stderr.
    """
    if records is None:
        records = reader.plan_records(plan_dir.parent.parent.parent, plan_dir.name)
    slices_path = plan_dir / "04-slices.md"
    if records.conflicts:
        lines: list[str] = []
        for conflict in records.conflicts:
            lines.append(f"  {conflict['reason']}")
            lines.extend(f"  {line}" for line in str(conflict["text"]).splitlines())
        print(
            f"error: {slices_path} contains rows that do not match "
            "slice_table.py's expected six-column shape "
            "(#, Epic, Slice, Ends with, Score, State):\n"
            + "\n".join(lines),
            file=sys.stderr,
        )
        sys.exit(1)

    if records.from_files:
        present = slices_path.exists()
    else:
        present = bool(records.slices)
    results: dict[str, str] = {"slices.file": "ok" if present else "missing"}
    if not present:
        results["slices.count"] = "zero"
        return results, []

    slices = [reader.slice_row(r, plan_dir.name, records.from_files) for r in records.slices]
    results["slices.count"] = str(len(slices)) if slices else "zero"
    return results, slices


def epics_with_multiple_slices(slices: list[dict]) -> list[str]:
    """Every epic id that carries more than one slice row, in the order it
    first appears. A single-slice epic never needs a Gate 4b design."""
    counts: dict[str, int] = {}
    order: list[str] = []
    for slice_row in slices:
        epic_id = slice_row["epic_id"]
        if epic_id not in counts:
            order.append(epic_id)
        counts[epic_id] = counts.get(epic_id, 0) + 1
    return [epic_id for epic_id in order if counts[epic_id] > 1]


def _epic_number(epic_id: str) -> float:
    """The number in the `E<n>` suffix of an epic key. A key without one sorts last."""
    match = re.search(r"E(\d+)$", epic_id)
    return int(match.group(1)) if match else float("inf")


def epic_id_to_filename(epic_id: str) -> str:
    """`<design>/<epic-id>` -> `epic-<epic-id>-design.md`, matching the
    per-epic filename SKILL.md's Gate 4b names. The scoped prefix (the
    design slug before the slash) is not part of the filename — only the
    bare epic id after it is."""
    bare_id = epic_id.split("/")[-1] if "/" in epic_id else epic_id
    return f"epic-{bare_id}-design.md"


def check_design_sections(text: str) -> str:
    missing = [s for s in REQUIRED_DESIGN_SECTIONS if s not in text]
    return "ok" if not missing else "incomplete:" + ",".join(missing)


def check_4b_approved(status_text: str | None, records: reader.PlanRecords | None = None) -> str:
    return gate_approval(records, status_text, (gate_status.STATUS_4B_RE, "gate4b"), "pending")


def check_4b(plan_dir: Path, slices: list[dict], status_text: str | None, records: reader.PlanRecords | None = None) -> dict[str, dict[str, str]]:
    results: dict[str, dict[str, str]] = {}
    approved_status = check_4b_approved(status_text, records)
    for epic_id in sorted(epics_with_multiple_slices(slices), key=_epic_number):
        design_path = plan_dir / epic_id_to_filename(epic_id)
        entry: dict[str, str] = {}
        if not design_path.exists():
            entry["design.file"] = "missing"
            entry["design.sections"] = "missing"
        else:
            entry["design.file"] = "ok"
            entry["design.sections"] = check_design_sections(design_path.read_text())
        entry["design.approved"] = approved_status
        results[epic_id] = entry
    return results


def check_4c(rubrics_dir: Path, slices: list[dict]) -> dict[str, str]:
    results: dict[str, str] = {}
    if not rubrics_dir.exists():
        results["rubrics.dir"] = "missing"
        results["rubrics.count"] = "zero"
        results["rubrics.per_slice"] = "missing:" + ",".join(str(s["n"]) for s in slices) if slices else "missing"
        return results

    results["rubrics.dir"] = "ok"
    rubric_files = sorted(rubrics_dir.glob("slice-*.md"))
    results["rubrics.count"] = str(len(rubric_files)) if rubric_files else "zero"

    have_numbers = set()
    rubric_re = re.compile(r"^slice-(\d+)\.md$")
    for path in rubric_files:
        m = rubric_re.match(path.name)
        if m:
            have_numbers.add(int(m.group(1)))

    missing_numbers = sorted(s["n"] for s in slices if s["n"] not in have_numbers)
    results["rubrics.per_slice"] = "ok" if not missing_numbers else "missing:" + ",".join(str(n) for n in missing_numbers)
    return results


# ADR-0032 date. A gate line approved on or after this date needs a link.
LINK_CUTOFF = "2026-09-28"
# Gates whose document has no viewer page. The user gets the file path.
GATES_WITHOUT_PAGE = {"2b"}
# The Gate 4 sub-line keys in the program envelope. They are not gate lines.
GATE4_SUBSTEPS = {"4a", "4b", "4c"}


def check_links(status_text: str | None, records: reader.PlanRecords | None = None) -> dict[str, str]:
    """Return "gate.<n>" -> "ok" | "n/a" | "missing" for top-level Gate lines.

    The link lives on the view line directly under the gate line, so the
    check reads the gate line and then the line after it. Nothing sits
    between the two: a gate line whose following line is not an indented
    `view:` line carries no link, and reads "missing" exactly as before.

    Under a store other than docs/plans, the status file is not read. The
    envelope decides the result, as files.py writes it. Each approved gate with
    a date gets a result from its `gate_view_<n>` key. An absent key reads
    NOT_HELD. Gate 2b has no page, so it reads "n/a".
    """
    if records is not None and not records.from_files:
        return envelope_links(records)
    if status_text is None:
        return {}
    results: dict[str, str] = {}
    for step in gate_status.parse_status_gates(status_text):
        date = gate_status.approved_date(step["state"])
        if date is None:
            continue
        gate = step["n"].lower()
        if gate in GATES_WITHOUT_PAGE or date < LINK_CUTOFF:
            results[f"gate.{gate}"] = "n/a"
        else:
            results[f"gate.{gate}"] = "ok" if step["view"] is not None else "missing"
    return results


def envelope_links(records: reader.PlanRecords) -> dict[str, str]:
    """Return the link results read from the program envelope."""
    results: dict[str, str] = {}
    envelope = records.program.envelope if records.program is not None else {}
    for key, state in envelope.items():
        if not key.startswith("gate") or key.startswith("gate_view_"):
            continue
        raw = key[len("gate"):]
        date = None if raw in GATE4_SUBSTEPS else gate_status.approved_date(str(state))
        if date is None:
            continue
        gate = raw.lower()
        view_key = f"gate_view_{raw}"
        if gate in GATES_WITHOUT_PAGE or date < LINK_CUTOFF:
            results[f"gate.{gate}"] = "n/a"
        elif view_key not in envelope:
            results[f"gate.{gate}"] = NOT_HELD
        else:
            results[f"gate.{gate}"] = "ok" if envelope[view_key] else "missing"
    return results


def is_ok(value: str) -> bool:
    if value == "ok":
        return True
    if value == "n/a":
        return True
    if value.isdigit() and int(value) > 0:
        return True
    return False


def all_ok(flat: dict[str, str]) -> bool:
    return all(is_ok(v) for v in flat.values())


def flatten(prefix: str, results: dict) -> dict[str, str]:
    flat: dict[str, str] = {}
    for key, value in results.items():
        if isinstance(value, dict):
            flat.update(flatten(f"{prefix}{key}.", value))
        else:
            flat[f"{prefix}{key}"] = value
    return flat


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--plan", required=True, help="plan dir to verify, e.g. docs/plans/<slug>")
    parser.add_argument(
        "--rubrics-dir",
        default=None,
        help="rubrics dir (default: .cobuilder/rubrics/<slug>, <slug> taken "
        "from the plan dir's basename)",
    )
    parser.add_argument("--json", action="store_true", help="emit machine-readable JSON instead of a table")
    parser.add_argument("--slice", type=int, help="run only the agent-use check of this slice number")
    return parser.parse_args()


def flatten_results(results: dict[str, dict]) -> dict[str, str]:
    """Flatten the gate results into one "<gate>.<key>" -> value map."""
    flat: dict[str, str] = {}
    flat.update(flatten("4a.", results["4a"]))
    for epic_id, entry in results["4b"].items():
        flat.update(flatten(f"4b.{epic_id}.", entry))
    flat.update(flatten("4c.", results["4c"]))
    flat.update(flatten("2b.", results["2b"]))
    flat.update(flatten("links.", results["links"]))
    return flat


def print_rows(entry: dict[str, str], indent: str) -> None:
    for key, value in entry.items():
        marker = "(ok)" if is_ok(value) else "(FAIL)"
        print(f"{indent}{key:<20} {value:<30} {marker}")


def print_table(slug: str, results: dict[str, dict], ok: bool) -> None:
    print(f"Gate 2b and Gate 4 — {slug}")
    print("--------")
    print("2b. Interaction design")
    print_rows(results["2b"], "  ")

    print("\n4a. Slice plan")
    print_rows(results["4a"], "  ")

    print("\n4b. Epic technical solution designs")
    if not results["4b"]:
        print("  no epic carries more than one slice — nothing required")
    for epic_id, entry in results["4b"].items():
        print(f"  {epic_id}")
        print_rows(entry, "    ")

    print("\n4c. Blind rubrics")
    print_rows(results["4c"], "  ")

    print("\nViewer links (ADR-0032)")
    print_rows(results["links"], "  ")

    print(f"\nOverall: {'OK' if ok else 'FAIL'}")
    if not ok:
        print_remediation(results)


def print_remediation(results: dict[str, dict]) -> None:
    missing_designs = [
        epic_id
        for epic_id, entry in results["4b"].items()
        if not is_ok(entry.get("design.file", "missing")) or not is_ok(entry.get("design.sections", "missing"))
    ]
    if missing_designs:
        print(
            "\nGate 4b is missing or incomplete for: " + ", ".join(missing_designs) + ".\n"
            "remediation: write docs/plans/<slug>/epic-<epic-id>-design.md for each, "
            "get user approval, and record it in 00-status.md."
        )
    if not all_ok(flatten("2b.", results["2b"])):
        print(
            "\nGate 2b is missing or incomplete.\n"
            "remediation: run the design-to-code skill, write "
            "docs/plans/<slug>/interaction-design.md and ui-spec.jsonc, "
            "get user approval, and record it in 00-status.md."
        )


def run_slice_option(slice_id: int | None, plan_dir: Path, rubrics_dir: Path) -> None:
    """Print the agent-use and structure gate result for --slice and exit 0 or 1. Return when --slice is absent."""
    if slice_id is None:
        return
    reason = agent_use.check_slice(plan_dir, rubrics_dir, slice_id)
    if reason == "ok":
        reason = "\n".join(structure_gate.check_slice(plan_dir, rubrics_dir, slice_id)) or "ok"
    print(reason)
    sys.exit(0 if reason == "ok" else 1)


def main() -> None:
    args = parse_args()

    plan_dir = Path(args.plan).resolve()
    if not plan_dir.exists():
        print(
            f"error: plan dir {plan_dir} does not exist.\n"
            "remediation: run Gate 4a first, and save 04-slices.md there.",
            file=sys.stderr,
        )
        sys.exit(1)

    slug = plan_dir.name
    # plan_dir is docs/plans/<slug>. Its repo root is three levels up:
    # docs/plans/<slug> -> docs/plans -> docs -> <repo-root>.
    repo_root = plan_dir.parent.parent.parent
    rubrics_dir = Path(args.rubrics_dir).resolve() if args.rubrics_dir else (repo_root / ".cobuilder" / "rubrics" / slug)
    run_slice_option(args.slice, plan_dir, rubrics_dir)

    # Under a store other than docs/plans, the gates read the tracker, not 00-status.md.
    records = reader.plan_records(repo_root, slug)
    status_path = plan_dir / "00-status.md"
    status_text = status_path.read_text() if records.from_files and status_path.exists() else None

    a_results, slices = check_4a(plan_dir, records)
    results = {
        "4a": a_results,
        "4b": check_4b(plan_dir, slices, status_text, records),
        "4c": check_4c(rubrics_dir, slices),
        "2b": check_2b(plan_dir, status_text, records),
        "links": check_links(status_text, records),
    }
    ok = all_ok(flatten_results(results))

    if args.json:
        payload = {"plan": str(plan_dir), "rubrics_dir": str(rubrics_dir), **results, "ok": ok}
        print(json.dumps(payload, indent=2, ensure_ascii=False))
    else:
        print_table(slug, results, ok)

    missing_links = [k.split(".", 1)[1] for k, v in results["links"].items() if v == "missing"]
    if missing_links:
        print(
            "\nViewer link missing for: " + ", ".join(f"Gate {g}" for g in missing_links) + ".\n"
            "remediation: run View mode with --route for the gate's page, and add "
            "a `view: <url>` line directly under the gate line in 00-status.md, "
            "indented two spaces.",
            file=sys.stderr,
        )
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
