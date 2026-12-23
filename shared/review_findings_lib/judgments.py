"""Read judgment files and apply each judgment to the finding with its review key.

Two entry shapes are legal. A keyed entry holds `key`, and `judgment` with `judgment.value`.
An old-shape entry, as in docs/architecture/review/review-findings-2026-11-30.json, holds `id`,
`type`, `raw`, and `judgment.judgment`. The join computes the key of an old-shape entry from
`type` and `raw`, and it never reads `id`. The `commit` field of a judgment file is ignored.
"""
from __future__ import annotations

from pathlib import Path

from . import join

JUDGMENT_VALUES = ("debt", "accepted", "false")
STRUCTURE_PREFIX = "structure:"


class JudgmentError(Exception):
    """A judgment entry is not legal, or two judgments name one review key."""


def _shape_error(entry: object) -> str | None:
    """Return why an entry is not legal, or None when it is."""
    if not isinstance(entry, dict):
        return "a judgment entry is not an object"
    if "key" in entry:
        return None if isinstance(entry["key"], str) and entry["key"] else "a judgment key is not a string"
    kind, raw = entry.get("type"), entry.get("raw")
    if not isinstance(kind, str) or not isinstance(raw, dict):
        return "a judgment entry names neither a key nor a type and a raw value"
    if kind.startswith(STRUCTURE_PREFIX) and "key" not in raw:
        return f"the structure judgment of {kind} holds no raw key"
    return None


def _family(kind: str) -> str:
    return "structure" if kind.startswith(STRUCTURE_PREFIX) else "habit"


def _old_shape_keys(root: Path, commit: str, entries: list[dict]) -> dict[int, str]:
    """Return the key of each old-shape entry, by its index in the file, with the record's suffix rule."""
    flat = [{"type": e["type"], "family": _family(e["type"]), "raw": e["raw"], "index": i}
            for i, e in enumerate(entries) if "key" not in e]
    return {row["index"]: row["key"] for row in join.key_findings(root, commit, flat)}


def _value_of(judgment: dict) -> str:
    """Return the value of a judgment: judgment.value, or judgment.judgment in the old shape."""
    value = judgment["value"] if "value" in judgment else judgment.get("judgment")
    if value not in JUDGMENT_VALUES:
        raise JudgmentError(f"judgment value {value!r} is not one of: {', '.join(JUDGMENT_VALUES)}")
    return value


def _detail(judgment: dict) -> dict:
    """Return the judgment as the record holds it: the value, and the other fields as they were."""
    kept = {name: field for name, field in judgment.items() if name not in ("judgment", "value")}
    return {**kept, "value": _value_of(judgment)}


def _read_file(root: Path, commit: str, data: object) -> list[tuple[str, dict]]:
    """Return (review key, judgment) for each entry of one judgment file, in file order."""
    entries = data.get("findings") if isinstance(data, dict) else None
    if not isinstance(entries, list):
        raise JudgmentError("a judgment file holds no findings list")
    for entry in entries:
        problem = _shape_error(entry)
        if problem is not None:
            raise JudgmentError(problem)
    computed = _old_shape_keys(root, commit, entries)
    rows = []
    for index, entry in enumerate(entries):
        judgment = entry.get("judgment")
        if not isinstance(judgment, dict):
            raise JudgmentError("a judgment entry holds no judgment object")
        key = entry["key"] if "key" in entry else computed[index]
        rows.append((key, _detail(judgment)))
    return rows


def apply_judgments(record: dict, files: list[dict], root: Path) -> list[str]:
    """Set the judgment of each finding that a judgment names, by review key. Return the unmatched keys.

    Each file is one judgment input, so the suffix of an old-shape key follows that file alone.
    Raise JudgmentError when a judgment is not legal or two judgments name one key. The record
    changes only after every file passes.
    """
    commit = record["commit"]
    pending: list[tuple[str, dict]] = []
    seen: set[str] = set()
    for data in files:
        for key, detail in _read_file(root, commit, data):
            if key in seen:
                raise JudgmentError(f"two judgments name the review key {key}")
            seen.add(key)
            pending.append((key, detail))
    by_key = {finding["key"]: finding for finding in record["findings"]}
    unmatched: list[str] = []
    for key, detail in pending:
        if key in by_key:
            by_key[key]["judgment"] = detail
        else:
            unmatched.append(key)
    return unmatched
