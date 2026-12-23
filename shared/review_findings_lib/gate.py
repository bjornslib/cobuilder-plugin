"""The marks gate: check one marks file against the joined findings record.

The gate reads the marks file with `json.loads` and an `object_pairs_hook` that fails on a
key that occurs twice in one object. A mark value outside `fix`, `drop`, and `undecided`,
a file with no `marks` object, or a record whose `findings` is not a list, raises
`GateFailure`. A key that the record does not hold, or a key whose `file_sha` differs
from the record, goes in `stale`. A `record_commit`
that differs from the commit of the record gives one warning. `apply_marks` sets the
effective mark of every finding and the `marks` block of the record.
"""
from __future__ import annotations

import json
from dataclasses import dataclass

MARK_VALUES = ("fix", "drop", "undecided")
UNDECIDED = "undecided"
APPLIED_MARKS = ("fix", "drop")


class GateFailure(Exception):
    """The marks file or the record is not legal: a key occurs twice, a mark value is not
    allowed, no marks object, or the findings of the record are not a list."""


@dataclass(frozen=True)
class GateResult:
    """One result of the gate: the applied count, the stale keys, and the warnings."""

    ok: bool
    applied: int
    stale: list[str]
    warnings: list[str]


def reject_duplicates(pairs: list[tuple[str, object]]) -> dict:
    """The object_pairs_hook of json.loads: fail on a key that occurs twice in one object."""
    seen: set[str] = set()
    for key, _ in pairs:
        if key in seen:
            raise GateFailure(f"the marks file holds the key {key} twice")
        seen.add(key)
    return dict(pairs)


def load_marks(text: str) -> dict:
    """Return the marks file, failing on a key that occurs twice in one object."""
    return json.loads(text, object_pairs_hook=reject_duplicates)


def _entries(marks: object) -> dict:
    """Return the marks object of the marks file, failing when the file holds no marks object."""
    entries = marks.get("marks") if isinstance(marks, dict) else None
    if not isinstance(entries, dict):
        raise GateFailure("the marks file holds no marks object")
    return entries


def _mark_of(entry: object) -> str:
    """Return the mark value of one entry, failing when it is not one of MARK_VALUES."""
    value = entry.get("mark") if isinstance(entry, dict) else None
    if value not in MARK_VALUES:
        raise GateFailure(f"the mark value {value!r} is not one of: {', '.join(MARK_VALUES)}")
    return str(value)


def _stale(key: str, entry: dict, by_key: dict) -> bool:
    """Return True when the record holds no such key, or the entry file_sha differs from its finding."""
    finding = by_key.get(key)
    return finding is None or entry.get("file_sha") != finding.get("file_sha")


def check(record: dict, marks: dict) -> GateResult:
    """Check the marks file against the record and return the result.

    Raise GateFailure on a mark value that is not allowed or on a record whose `findings`
    is not a list. A key that is stale goes in the result; a `record_commit` that differs
    from the record gives one warning. The marks still apply on a warning and on stale keys.
    """
    entries = _entries(marks)
    findings = record.get("findings", [])
    if not isinstance(findings, list):
        raise GateFailure("the record holds no findings list")
    by_key = {finding["key"]: finding for finding in findings}
    stale: list[str] = []
    applied = 0
    for key, entry in entries.items():
        mark = _mark_of(entry)
        if _stale(key, entry, by_key):
            stale.append(key)
        elif mark in APPLIED_MARKS:
            applied += 1
    warnings: list[str] = []
    if marks.get("record_commit") != record.get("commit"):
        warnings.append("record_commit differs from the commit of the record")
    return GateResult(ok=True, applied=applied, stale=stale, warnings=warnings)


def apply_marks(record: dict, marks: dict, result: GateResult, source: dict) -> dict:
    """Set the effective mark of every finding and the marks block of the record. Return the record.

    A checked `fix` or `drop` entry gives that value. A missing entry, an `undecided` entry,
    or a stale entry gives `undecided`. The gate never gives `fix` to an `undecided` entry.
    """
    entries = _entries(marks)
    stale = set(result.stale)
    for finding in record.get("findings", []):
        entry = entries.get(finding["key"])
        if finding["key"] in stale or entry is None:
            finding["mark"] = UNDECIDED
        else:
            finding["mark"] = entry["mark"]
    record["marks"] = source
    return record
