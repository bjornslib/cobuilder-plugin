"""The source roots of the Python project that holds a file.

A project with a src layout imports its package by the package name, not by the
path from the repo top. The roots tell the reader where such a name starts.
"""
from __future__ import annotations

import posixpath
import tomllib
from functools import lru_cache
from pathlib import Path


def source_roots(folder: str, top: Path) -> tuple[str, ...]:
    """Return the source roots, as repo-relative folders, of the project that holds folder.

    The project is the nearest folder, from folder up to the repo top, that holds a
    pyproject.toml. Its roots are its src folder when it exists, and each entry of
    the pytest pythonpath setting. A folder with no project gives no root.
    """
    project = _project_folder(folder, top)
    return () if project is None else _roots_of(project, top)


def _project_folder(folder: str, top: Path) -> str | None:
    """Return the nearest folder that holds a pyproject.toml, or None."""
    current = folder
    while True:
        if (top / current / "pyproject.toml").is_file():
            return current
        if not current:
            return None
        current = posixpath.dirname(current)


@lru_cache(maxsize=None)
def _roots_of(project: str, top: Path) -> tuple[str, ...]:
    """Return the roots of one project. The result is cached for each project folder."""
    roots = [posixpath.join(project, "src")] if (top / project / "src").is_dir() else []
    try:
        data = tomllib.loads((top / project / "pyproject.toml").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return tuple(roots)
    entries = data.get("tool", {}).get("pytest", {}).get("ini_options", {}).get("pythonpath", [])
    for entry in [entries] if isinstance(entries, str) else entries:
        if isinstance(entry, str):
            roots.append(posixpath.normpath(posixpath.join(project, entry)))
    return tuple(dict.fromkeys("" if root == "." else root for root in roots))
