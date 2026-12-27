"""Git helpers for the portfolio integration tests. Not a test module.

Each helper sets the author and commit dates, so the commit hashes repeat from run to run.
"""
from __future__ import annotations

import os
import subprocess
from pathlib import Path

FIXED_DATE = "2026-12-01T09:00:00+00:00"
INTEGRATION = "claude/sn-pov-build"


def git(repo: Path, *args: str) -> str:
    """Run one git command in the repo and return its standard output. A failure raises."""
    env = {**os.environ, "GIT_AUTHOR_DATE": FIXED_DATE, "GIT_COMMITTER_DATE": FIXED_DATE}
    result = subprocess.run(
        ["git", *args], cwd=repo, env=env, capture_output=True, text=True, check=False, timeout=60,
    )
    assert result.returncode == 0, f"git {' '.join(args)} failed: {result.stderr}"
    return result.stdout.strip()


def start_integration(repo: Path, branch: str = INTEGRATION) -> None:
    """Create the integration branch at the current commit and check it out."""
    git(repo, "checkout", "-q", "-b", branch)


def merge_branch(repo: Path, branch: str, subject: str, into: str = INTEGRATION) -> None:
    """Make a branch with one commit, then merge it into `into` with a merge commit and this subject."""
    git(repo, "checkout", "-q", into)
    git(repo, "checkout", "-q", "-b", branch)
    note = repo / "branch-notes" / (branch.replace("/", "-") + ".txt")
    note.parent.mkdir(exist_ok=True)
    note.write_text(f"work of {branch}\n", encoding="utf-8")
    git(repo, "add", str(note))
    git(repo, "commit", "-q", "-m", f"work on {branch}")
    git(repo, "checkout", "-q", into)
    git(repo, "merge", "-q", "--no-ff", "-m", subject, branch)


def unmerged_branch(repo: Path, branch: str, into: str = INTEGRATION) -> None:
    """Make a branch with one commit that `into` does not hold. Leave `into` checked out."""
    git(repo, "checkout", "-q", into)
    git(repo, "checkout", "-q", "-b", branch)
    note = repo / "branch-notes" / (branch.replace("/", "-") + ".txt")
    note.parent.mkdir(exist_ok=True)
    note.write_text(f"work of {branch}\n", encoding="utf-8")
    git(repo, "add", str(note))
    git(repo, "commit", "-q", "-m", f"work on {branch}")
    git(repo, "checkout", "-q", into)


def delete_branch(repo: Path, branch: str) -> None:
    git(repo, "branch", "-q", "-D", branch)


def add_remote_ref(repo: Path, branch: str, remote: str = "origin") -> None:
    """Make `refs/remotes/<remote>/<branch>` point at the tip of the local branch."""
    git(repo, "update-ref", f"refs/remotes/{remote}/{branch}", branch)


def merge_count(repo: Path, branch: str = INTEGRATION) -> int:
    return int(git(repo, "rev-list", "--merges", "--count", branch))
