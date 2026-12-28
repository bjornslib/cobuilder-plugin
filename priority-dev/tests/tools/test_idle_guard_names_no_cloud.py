"""The general idle guard names no cloud: each fact of a cloud is in a machine file."""

from idle_guard_support import GUARD


def test_the_general_guard_does_not_name_lightning():
    assert "lightning" not in GUARD.read_text().lower()
