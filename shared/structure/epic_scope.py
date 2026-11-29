"""The epic scope of an evidence packet: the files that an epic changed, and what they import.

The epic files are the files that differ between the epic base and the work tree, plus the
untracked files. The scope set holds each epic file and each file that an epic file imports
directly, one hop along the outgoing imports. A finding is in scope when its path is in the
set. Only the path counts, so a second file in a fact such as other does not.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

from .git import GitError, slice_files
from .locality import import_graph


def epic_scope(root: Path, epic_base: str) -> tuple[set[str], list[str]]:
    """Return the scope set of the epic from epic_base, and one line for each file that fails.

    The root is the repo top folder. Raise GitError when epic_base is not a commit.
    """
    changed = slice_files(root, epic_base)
    epic = sorted({*changed["added"], *changed["modified"]})
    graph, notes = import_graph(root, epic)
    scope = set(epic)
    for rel in epic:
        scope.update(graph[rel])
    return scope, notes


def add_epic_scope(root: Path, epic_base: str, packet: dict[str, Any]) -> None:
    """Add the in_epic_scope fact to each finding of the packet, in place.

    A bad epic_base gives one not_analysed line, and no finding gets the fact.
    """
    try:
        scope, notes = epic_scope(root, epic_base)
    except GitError as error:
        line = " ".join(f"not analysed: epic base: {error}".split())
        packet["not_analysed"] = [*packet["not_analysed"], line]
        return
    for item in packet["findings"]:
        item["in_epic_scope"] = item.get("path") in scope
    packet["not_analysed"] = list(dict.fromkeys([*packet["not_analysed"], *notes]))
