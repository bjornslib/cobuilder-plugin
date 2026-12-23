"""Read the commit, the blob hash, and the source lines of a path from git.

The functions read git objects only. They never read the work tree, so an edit after the
scan does not change a key.
"""
from __future__ import annotations

import functools
import re
import subprocess
from pathlib import Path

LANG_SUFFIX = re.compile(r":[A-Za-z]+$")
PLUGINS_PREFIX = "plugins/"


class GitError(Exception):
    """A git command that the join needs has failed."""


def _git(root: Path, *args: str) -> subprocess.CompletedProcess:
    return subprocess.run(["git", "-C", str(root), *args], capture_output=True)


def head_commit(root: Path) -> str:
    """Return the full sha of HEAD in the repo at root."""
    proc = _git(root, "rev-parse", "HEAD")
    if proc.returncode != 0:
        raise GitError(proc.stderr.decode("utf-8", "replace").strip() or "git rev-parse HEAD failed")
    return proc.stdout.decode("utf-8", "replace").strip()


def _exists(root: Path, commit: str, path: str) -> bool:
    return _git(root, "cat-file", "-e", f"{commit}:{path}").returncode == 0


def resolve_path(root: Path, commit: str, path: str) -> str | None:
    """Return the path that exists at the commit, or None.

    A final ':<word>' is stripped first. A path that is not found is tried again
    with the 'plugins/' prefix.
    """
    stripped = LANG_SUFFIX.sub("", path)
    for candidate in (stripped, PLUGINS_PREFIX + stripped):
        if _exists(root, commit, candidate):
            return candidate
    return None


def blob_sha(root: Path, commit: str, path: str) -> str | None:
    """Return the git blob hash of the path at the commit, or None."""
    proc = _git(root, "rev-parse", f"{commit}:{path}")
    if proc.returncode != 0:
        return None
    return proc.stdout.decode("utf-8", "replace").strip()


@functools.lru_cache(maxsize=None)
def _lines(root: str, commit: str, path: str) -> tuple[str, ...] | None:
    """Return the lines of one file at the commit. Each file is read once per process."""
    proc = subprocess.run(["git", "-C", root, "show", f"{commit}:{path}"], capture_output=True)
    if proc.returncode != 0:
        return None
    return tuple(proc.stdout.decode("utf-8", "replace").split("\n"))


def source_line(root: Path, commit: str, path: str, line: int) -> str | None:
    """Return the 1-indexed line of the file at the commit, or None when it does not exist."""
    lines = _lines(str(root), commit, path)
    if lines is None or not 1 <= line <= len(lines):
        return None
    return lines[line - 1]
