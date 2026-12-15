"""Builds a repo with one portfolio, a fake tracker, and five member plans. Not a test module.

The repo shape serves the portfolio report tests. Slice numbers differ across members, so no
slice number clash arises. The State cells of the plan tables disagree with the tracker on
purpose, so a test can show that a cell sets no count.
"""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

import _tracker_port_support as support
from _tracker_port_support import REPO_ROOT

REPORT_SCRIPT = REPO_ROOT / "shared" / "portfolio_report.py"
PORTFOLIO = "demo-pov"

# member -> epic -> (epic title, [(slice number, slice title, State cell)])
PLANS: dict[str, dict[str, tuple[str, list[tuple[int, str, str]]]]] = {
    "alpha": {
        "E1": ("First epic", [(1, "Alpha first", "pending"), (2, "Alpha second", "pending"), (3, "Alpha third", "done")]),
        "E2": ("Delivered elsewhere", [(4, "Alpha fourth", "pending"), (5, "Alpha fifth", "pending")]),
        "E3": (
            "Third epic",
            [(6, "Alpha sixth", "pending"), (7, "Alpha seventh", "pending"), (8, "Alpha eighth", "pending")],
        ),
    },
    "beta": {
        "E1": ("Beta first", [(11, "Beta first", "pending"), (12, "Beta second", "pending")]),
        "E2": ("Beta second", [(13, "Beta third", "pending"), (14, "Beta fourth", "pending")]),
    },
    "gamma": {"E1": ("Gamma first", [(21, "Gamma first", "pending"), (22, "Gamma second", "pending")])},
    "delta": {"E1": ("Delta first", [(31, "Delta first", "pending"), (32, "Delta second", "pending")])},
    "omega": {
        "E1": ("Omega first", [(41, "Omega first", "pending"), (42, "Omega second", "pending"), (43, "Omega third", "pending")])
    },
}

# slice id -> (lifecycle, envelope). A slice that is not here has no tracker record.
TRACKER_SLICES: dict[str, tuple[str, dict]] = {
    "alpha/1": ("closed", {"score": 0.9}),
    "alpha/2": ("in_progress", {}),
    "alpha/3": ("open", {}),
    "alpha/4": ("closed", {"score": 0.8}),
    "alpha/5": ("closed", {"score": 0.7}),
    "alpha/7": ("closed", {"outcome": "skipped", "reason": "not needed"}),
    "alpha/8": ("closed", {"outcome": "escalated", "reason": "did not pass"}),
    "beta/11": ("closed", {"score": 0.8}),
    "beta/12": ("closed", {"score": 0.95}),
    "beta/13": ("open", {}),
    "beta/14": ("open", {}),
    "gamma/21": ("open", {}),
    "gamma/22": ("open", {}),
    "delta/31": ("closed", {"score": 0.9}),
    "delta/32": ("closed", {"score": 0.9}),
    "omega/41": ("open", {}),
    "omega/42": ("open", {}),
    "omega/43": ("open", {}),
}

PORTFOLIO_FILE = {
    "name": PORTFOLIO,
    "title": "Demo proof of value",
    "outcome": "Every counted slice is validated",
    "members": [
        {"program": "alpha"},
        {"program": "beta"},
        {"program": "gamma", "counts_as": "alpha/E2"},
        {"program": "delta", "left": {"date": "2026-11-30", "reason": "Cut from the build"}},
        {"program": "omega"},
    ],
}

SLICE_STATES = ("cut", "merged", "integrated", "validated", "in progress", "planned", "unknown")


def _record(id: str, kind: str, parent: str | None, lifecycle: str, envelope: dict) -> dict:
    return {
        "id": id, "kind": kind, "parent": parent, "blocked_by": [], "lifecycle": lifecycle,
        "assignee": None, "envelope": envelope, "external_ref": None,
    }


def _plan_table(program: str, epics: dict) -> str:
    rows = ["# Slices", "", "| # | Epic | Slice | Ends with | Score | State |", "|---|---|---|---|---|---|"]
    for epic, (title, slices) in epics.items():
        rows.append(f"| | **`{program}/{epic}` — {title}** | | | | |")
        for n, name, cell in slices:
            rows.append(f"| {n} | `{program}/{epic}` | {name} | Ends {n} | — | {cell} |")
    return "\n".join(rows) + "\n"


def _write_plans(repo: Path) -> None:
    for program, epics in PLANS.items():
        folder = repo / "docs" / "plans" / program
        folder.mkdir(parents=True)
        (folder / "04-slices.md").write_text(_plan_table(program, epics), encoding="utf-8")
        (folder / "00-status.md").write_text("# Status\n\n- Gate 1 — Intent: passed\n", encoding="utf-8")


def _tracker_corpus() -> dict[str, list[dict]]:
    programs, epics, slices = [], [], []
    for program, plan in PLANS.items():
        stage = {"stage": "superseded"} if program == "omega" else {}
        programs.append(_record(program, "program", None, "open", stage))
        for epic, (_, rows) in plan.items():
            lifecycle = "closed" if (program, epic) == ("alpha", "E2") else "open"
            epics.append(_record(f"{program}/{epic}", "epic", program, lifecycle, {}))
            for n, name, _ in rows:
                held = TRACKER_SLICES.get(f"{program}/{n}")
                if held is not None:
                    envelope = {"feature": program, "n": n, "title": name, **held[1]}
                    slices.append(_record(f"{program}/{n}", "slice", f"{program}/{epic}", held[0], envelope))
    return {"program": programs, "epics": epics, "slices": slices, "prs": []}


def make_portfolio_repo(tmp_path: Path) -> Path:
    """Write the repo and return its folder. It holds a git repo, a fake tracker, and the plans."""
    repo = tmp_path / "repo"
    repo.mkdir()
    corpus = tmp_path / "corpus"
    corpus.mkdir()
    for name, rows in _tracker_corpus().items():
        (corpus / f"{name}.json").write_text(json.dumps(rows), encoding="utf-8")
    _write_plans(repo)
    omega_design = repo / "docs" / "architecture" / "designs" / "omega"
    omega_design.mkdir(parents=True)
    (omega_design / "goal.json").write_text(
        json.dumps({"name": "omega", "title": "Omega", "outcome": "x", "stage": "superseded", "epics": [{"id": "E1"}]}),
        encoding="utf-8",
    )
    folder = repo / "docs" / "architecture" / "portfolios" / PORTFOLIO
    folder.mkdir(parents=True)
    (folder / "portfolio.json").write_text(json.dumps(PORTFOLIO_FILE, indent=2), encoding="utf-8")
    config = repo / ".cobuilder"
    config.mkdir()
    (config / "tracker.yaml").write_text(f"adapter: fake\ncorpus: {json.dumps(str(corpus))}\n", encoding="utf-8")
    support.init_git_repo(repo)
    return repo


def run_report(repo: Path, *args: str) -> subprocess.CompletedProcess[str]:
    """Run portfolio_report.py from the repo root, as a session does."""
    return subprocess.run(
        ["uv", "run", str(REPORT_SCRIPT), *args],
        cwd=repo, capture_output=True, text=True, timeout=180, check=False,
    )
