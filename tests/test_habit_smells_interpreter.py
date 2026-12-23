"""The stated_interpreter reader of shared/habit_smells.py (slice 3 of
review-findings-feedback, epic E1).

The scan reuses this reader to run a tool the OS cannot exec, so a tool file
that holds non-UTF-8 bytes must still yield the interpreter its shebang names,
and the scan writes its full-tree habit record instead of a traceback.
"""
from __future__ import annotations

import sys
from pathlib import Path

SHARED = Path(__file__).resolve().parent.parent / "shared"
sys.path.insert(0, str(SHARED))

import habit_smells  # noqa: E402  (the stated_interpreter reader under test)


def test_stated_interpreter_reads_a_tool_file_holding_non_utf8_bytes(tmp_path):
    # The shebang names python; the bytes below it are not UTF-8. The reader
    # replaces them and still returns the interpreter.
    tool = tmp_path / "habit-sensors"
    tool.write_bytes(b"#!/usr/bin/env python3\n\xff\xfe not utf-8 bytes\n")
    assert "python" in habit_smells.stated_interpreter(tool)
