"""Read the Hours section of each slice report.

A slice report sits at `docs/plans/<slug>/slice-reports/<letters><n>.md`. Its
first "Hours" heading holds a table, a bullet list, or both. A table row or a
bullet that starts with "Human hours" is a human row, and one that starts with
"AI hours" is an AI row. A bullet reads as "<kind>: <text>", and a bullet with
no colon is not a row. The entity id is `<slug>/<n>`, the same id as the slice
entity.

A figure is the first number of the second cell, after "Stage <n>" and a date
are removed. A cell with no figure gives null. A total is null when the slice
has no row of that kind or when any row of that kind has a null figure. The
two totals are never added together.
"""
from __future__ import annotations

import re
from pathlib import Path

PLANS_SUBDIR = Path("docs") / "plans"
REPORT_RE = re.compile(r"^[A-Za-z]*(\d+)\.md$")
HOURS_HEADING_RE = re.compile(r"^##\s+(\d+\.\s+)?Hours\b")
NOT_A_FIGURE_RE = re.compile(r"Stage\s+\d+|\d{1,2}\s+[A-Za-z]+\s+\d{4}|\d{4}-\d{2}-\d{2}", re.IGNORECASE)
NUMBER_RE = re.compile(r"\d+(?:\.\d+)?")
ROW_KINDS = (("Human hours", "human"), ("AI hours", "ai"))
BULLET_RE = re.compile(r"^[-*+]\s+(.*)$")


def figure_of(cell: str) -> float | None:
    match = NUMBER_RE.search(NOT_A_FIGURE_RE.sub(" ", cell))
    return float(match.group()) if match else None


def total_of(rows: list[dict]) -> float | None:
    if not rows or any(row["hours"] is None for row in rows):
        return None
    return round(sum(row["hours"] for row in rows), 4)


def hours_lines(text: str) -> list[str]:
    lines = text.splitlines()
    start = next((i for i, line in enumerate(lines) if HOURS_HEADING_RE.match(line)), None)
    if start is None:
        return []
    end = next((i for i in range(start + 1, len(lines)) if lines[i].startswith("## ")), len(lines))
    return lines[start + 1 : end]


def cells_of(line: str) -> list[str]:
    """Return the kind and the text of a table row or a bullet, or an empty list."""
    stripped = line.strip()
    if stripped.startswith("|"):
        return [cell.strip() for cell in stripped.strip("|").split("|")][:2]
    bullet = BULLET_RE.match(stripped)
    kind, colon, text = bullet.group(1).partition(":") if bullet else ("", "", "")
    return [kind.strip(), text.strip()] if colon else []


def read_rows(text: str) -> dict[str, list[dict]]:
    rows: dict[str, list[dict]] = {"human": [], "ai": []}
    for line in hours_lines(text):
        cells = cells_of(line)
        if len(cells) < 2:
            continue
        for prefix, key in ROW_KINDS:
            if cells[0].startswith(prefix):
                rows[key].append({"kind": cells[0], "text": cells[1], "hours": figure_of(cells[1])})
    return rows


def project_report(slug: str, n: int, path: Path, repo: Path) -> dict | None:
    try:
        rows = read_rows(path.read_text())
    except OSError:
        return None
    if not rows["human"] and not rows["ai"]:
        return None
    return {
        "id": f"{slug}/{n}",
        "feature_slug": slug,
        "n": n,
        "source_path": str(path.relative_to(repo)),
        "human": rows["human"],
        "ai": rows["ai"],
        "human_total": total_of(rows["human"]),
        "ai_total": total_of(rows["ai"]),
    }


def collect(repo: Path) -> list[dict]:
    plans_dir = repo / PLANS_SUBDIR
    if not plans_dir.is_dir():
        return []
    found: list[tuple[str, int, dict]] = []
    for slug_dir in sorted(p for p in plans_dir.iterdir() if p.is_dir()):
        for path in (slug_dir / "slice-reports").glob("*.md"):
            match = REPORT_RE.match(path.name)
            entity = match and project_report(slug_dir.name, int(match.group(1)), path, repo)
            if entity:
                found.append((slug_dir.name, entity["n"], entity))
    found.sort(key=lambda item: item[:2])
    return [entity for _, _, entity in found]
