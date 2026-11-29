"""Tests for the regenerate port with a pipe in a slice row (structure-tidy-step, slice 15).

A slice row can hold a pipe in a code span, such as `a|b`, or as an escaped
pipe. The row splits on "|", so its cell count changes. Regeneration must still
write the Score and State cells, which are the last two cells of the row.
"""

from __future__ import annotations

import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "shared"))

from tracker_port import FakeAdapter  # noqa: E402
from tracker_port.regenerate import regenerate  # noqa: E402

REPO_DIR = Path(__file__).resolve().parent.parent
FIXTURES_DIR = REPO_DIR / "tests" / "fixtures" / "tracker"
CORPUS_DIR = FIXTURES_DIR / "regenerate-corpus"
PLANS_DIR = FIXTURES_DIR / "plans"
PROGRAM = "beads-storage-mini"
STATUS = "00-status.md"
SLICES = "04-slices.md"

# Corpus facts: slice 1 is closed with score 0.917. Slice 2 is closed with
# score 0.8 on attempt 2. Slice 3 is open with no score.

ROW_1_CODE_SPAN = "| 1 | `beads-storage-mini/E1` | Lists `a|b` programs | Programs list from the tree | — | pending |"
ROW_1_ESCAPED = r"| 1 | `beads-storage-mini/E1` | Lists a \| b | Programs list from the tree | — | pending |"
ROW_2_PLAIN = "| 2 | `beads-storage-mini/E1` | Contract cases pass | Contract cases pass | — | pending |"
ROW_3_CODE_SPAN = "| 3 | `beads-storage-mini/E1` | Dry run `x|y` matches the fixture | Dry run matches the fixture | — | pending |"

DONE_1_CODE_SPAN = "| 1 | `beads-storage-mini/E1` | Lists `a|b` programs | Programs list from the tree | 0.917 | done |"
DONE_1_ESCAPED = r"| 1 | `beads-storage-mini/E1` | Lists a \| b | Programs list from the tree | 0.917 | done |"
DONE_2_PLAIN = "| 2 | `beads-storage-mini/E1` | Contract cases pass | Contract cases pass | 0.8 (attempt 2) | done |"


def _write_plan(tmp_path: Path, slice_rows: list[str]) -> Path:
    """Write a mini plan with the given slice rows under tmp_path and return the plans root."""
    plans_root = tmp_path / "plans"
    plan = plans_root / PROGRAM
    plan.mkdir(parents=True)
    shutil.copy(PLANS_DIR / PROGRAM / STATUS, plan / STATUS)
    # Keep the title, the table header, the separator, and the epic row from the fixture.
    head = (PLANS_DIR / PROGRAM / SLICES).read_text(encoding="utf-8").splitlines()[:5]
    (plan / SLICES).write_text("\n".join(head + slice_rows) + "\n", encoding="utf-8")
    return plans_root


def _run(plans_root: Path) -> None:
    regenerate(FakeAdapter(CORPUS_DIR), PROGRAM, plans_root)


def _row(plans_root: Path, n: int) -> str:
    """Return slice row n of the rewritten slice table."""
    lines = (plans_root / PROGRAM / SLICES).read_text(encoding="utf-8").splitlines()
    return next(line for line in lines if line.startswith(f"| {n} |"))


def _split_state(row: str) -> tuple[str, str, str]:
    """Split a row into the text before its Score cell, its Score cell, and its State cell."""
    head, score, state, _ = row.rsplit("|", 3)
    return head, score, state


def test_code_span_pipe_row_gets_score_and_state(tmp_path: Path) -> None:
    plans_root = _write_plan(tmp_path, [ROW_1_CODE_SPAN])
    _run(plans_root)

    assert _row(plans_root, 1) == DONE_1_CODE_SPAN


def test_escaped_pipe_row_gets_score_and_state(tmp_path: Path) -> None:
    plans_root = _write_plan(tmp_path, [ROW_1_ESCAPED])
    _run(plans_root)

    assert _row(plans_root, 1) == DONE_1_ESCAPED


def test_mixed_plan_updates_plain_row_and_keeps_pipe_text(tmp_path: Path) -> None:
    plans_root = _write_plan(tmp_path, [ROW_1_ESCAPED, ROW_2_PLAIN, ROW_3_CODE_SPAN])
    _run(plans_root)

    # The row with no pipe updates, as it did before this change.
    assert _row(plans_root, 2) == DONE_2_PLAIN

    # The pipe row keeps its text before the Score cell. Its last two cells update.
    head_before, _, _ = _split_state(ROW_1_ESCAPED)
    head_after, score, state = _split_state(_row(plans_root, 1))
    assert head_after == head_before
    assert (score, state) == (" 0.917 ", " done ")

    # Slice 3 is open. Its pipe text and its last two cells stay as they were.
    assert _split_state(_row(plans_root, 3)) == _split_state(ROW_3_CODE_SPAN)
