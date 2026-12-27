"""Follow-up of portfolio-status/E1: the notes of index schema 1.7 name the null and unread stage change.

Schema 1.7 holds two changes. The first is the portfolio entity and the epic states. The second is a design
entity with `stage` null and `stage_source` "unread" for an unreadable tracker. The comment above
`INDEX_SCHEMA_VERSION` in `build_index.py` and the docstring of `migrate_bundle.py` both name the second change,
so a reader of an old index knows what to expect.

Run with: uv run pytest tests/test_index_schema_notes.py -q
"""
from __future__ import annotations

import re
import sys

import _tracker_port_support as support

sys.path.insert(0, str(support.SHARED_DIR))

import build_index  # noqa: E402
import migrate_bundle  # noqa: E402


def constant_comment() -> str:
    """The comment lines directly above the INDEX_SCHEMA_VERSION constant."""
    lines = (support.SHARED_DIR / "build_index.py").read_text(encoding="utf-8").splitlines()
    end = next(n for n, line in enumerate(lines) if line.startswith("INDEX_SCHEMA_VERSION ="))
    start = end
    while start > 0 and lines[start - 1].startswith("#"):
        start -= 1
    return "\n".join(lines[start:end])


def test_the_index_schema_version_is_1_7() -> None:
    assert build_index.INDEX_SCHEMA_VERSION == "1.7"


def test_the_comment_of_the_constant_names_the_unread_stage_change() -> None:
    comment = constant_comment()
    assert "1.7" in comment
    assert re.search(r"\bunread\b", comment), comment
    assert "stage" in comment


def test_the_notes_of_migrate_bundle_name_the_unread_stage_change_at_1_7() -> None:
    notes = migrate_bundle.__doc__ or ""
    assert "1.7" in notes, "the notes name no index schema 1.7"
    mention = [line for line in notes.splitlines() if re.search(r"\bunread\b", line)]
    assert mention, "the notes of migrate_bundle.py never name the unread stage"
    assert any("stage" in line for line in mention), mention
