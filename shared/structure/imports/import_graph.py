"""The import graph of the structure signals: the references of each file, and the import groups of a folder.

Two files join one import group when one imports the other. The boundary checks
in boundary.py reuse scan_file.
"""
from __future__ import annotations

import tokenize
from collections.abc import Sequence
from pathlib import Path

from ..config import Config
from ..names import folder_of
from .python_refs import python_refs
from .source import language_of, read_source
from .ts_refs import ts_refs
from ..types import Scan


def scan_file(rel: str, top: Path, paths: Sequence[str]) -> Scan:
    """Return the references of one repo file, and the line that says why it was not read.

    The paths are the boundary paths that a path string must start with.
    """
    language = language_of(rel)
    if language is None:
        return Scan((), None)
    try:
        text = read_source(rel, top)
        if language == "python":
            found = python_refs(rel, text, top, list(paths))
        else:
            found = ts_refs(rel, text, top, list(paths))
    except (OSError, ValueError, SyntaxError, tokenize.TokenError) as error:
        problem = f"{rel}: not analysed, the file cannot be read or does not parse ({error})."
        return Scan((), problem)
    return Scan(tuple(sorted(found, key=lambda ref: (ref.line, ref.target))), None)


def import_groups(
    folder: str, rels: Sequence[str], top: Path, config: Config
) -> tuple[tuple[tuple[str, ...], ...] | None, tuple[str, ...]]:
    """Return the import groups of the code files in one folder, and the lines that say why.

    Two files join one group when one imports the other. A group holds two or more
    files, and the largest group comes first. A folder with more than
    config.parse_cap code files is not read, so the groups are None.
    """
    siblings = sorted(rel for rel in rels if folder_of(rel) == folder and language_of(rel))
    if len(siblings) > config.parse_cap:
        note = (
            f"{folder}: {len(siblings)} code files, over the parse cap of {config.parse_cap}. "
            "The import groups are not read."
        )
        return None, (note,)
    members = set(siblings)
    edges: list[tuple[str, str]] = []
    notes: list[str] = []
    for rel in siblings:
        scan = scan_file(rel, top, ())
        if scan.problem is not None:
            notes.append(scan.problem)
        for ref in scan.references:
            if ref.kind == "import" and ref.target in members and ref.target != rel:
                edges.append((rel, ref.target))
    return connected_groups(siblings, edges), tuple(notes)


def connected_groups(names: list[str], edges: list[tuple[str, str]]) -> tuple[tuple[str, ...], ...]:
    """Return each set of two or more connected names, sorted, with the largest set first."""
    parent = {name: name for name in names}

    def root_of(name: str) -> str:
        while parent[name] != name:
            name = parent[name]
        return name

    for left, right in edges:
        parent[root_of(left)] = root_of(right)
    sets: dict[str, list[str]] = {}
    for name in names:
        sets.setdefault(root_of(name), []).append(name)
    groups = [tuple(sorted(members)) for members in sets.values() if len(members) > 1]
    return tuple(sorted(groups, key=lambda group: (-len(group), group)))
