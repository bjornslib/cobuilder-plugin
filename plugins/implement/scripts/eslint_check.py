"""Find the two ways in which ESLint coaching fails without a message.

habit-hooks runs ESLint once for all the files of a run. When one file has no
eslint.config, ESLint stops, and habit-hooks lints every file again with its
own config. `--all` then differs from `--file`. habit-hooks also passes
`--no-warn-ignored`, so a TypeScript file that no config block matches gives a
clean result, although ESLint never read it.

`habit_coach.py --check` calls problem(). A repo with no eslint.config at all
passes, because each mode then uses the config of habit-hooks.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess

PROBE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "eslint_probe.cjs")

LINTABLE = (".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs")

# The file list must be the list of habit-hooks itself, so this runs in the
# Python of habit-hooks and asks it for the `--all` scope.
SCOPE_SNIPPET = """
import argparse, json, pathlib, sys
from habit_hooks.config import load_config
from habit_hooks.scope import resolve_scope
root = pathlib.Path.cwd()
config = load_config(root)
args = argparse.Namespace(file=None, branch=None, last=None, since=None, all=True)
eslint = config.sensors.get("eslint") if hasattr(config, "sensors") else None
extra = list(getattr(eslint, "args", None) or [])
json.dump({"files": resolve_scope(args, config, root).files, "args": extra}, sys.stdout)
"""


class CheckError(Exception):
    """The check could not run, so it cannot report success."""


def _run(argv: list[str], root: str, stdin: str = "") -> dict:
    try:
        result = subprocess.run(
            argv, cwd=root, input=stdin, capture_output=True, text=True, timeout=120
        )
        if result.returncode == 0:
            return json.loads(result.stdout)
        reason = (result.stderr.strip().splitlines() or ["no error text"])[-1]
    except (OSError, subprocess.TimeoutExpired, json.JSONDecodeError) as error:
        reason = str(error)
    raise CheckError(reason)


def _tracks_typescript(root: str) -> bool:
    try:
        result = subprocess.run(
            ["git", "-C", root, "ls-files", "--", "*.ts", "*.tsx"],
            capture_output=True, text=True, timeout=30,
        )
    except (OSError, subprocess.TimeoutExpired):
        return False
    return bool(result.stdout.strip())


def habit_scope(root: str) -> dict:
    """Return the files and the ESLint args that habit-hooks uses for `--all`."""
    binary = shutil.which("habit-sensors")
    if binary is None:
        raise CheckError("habit-sensors is not on PATH")
    with open(binary, "rb") as script:
        first = script.readline().decode("utf-8", "replace").strip()
    if not first.startswith("#!"):
        raise CheckError(f"cannot find the Python of {binary}")
    return _run([*first[2:].split(), "-c", SCOPE_SNIPPET], root)


def _config_argument(args: list[str]) -> str | None:
    for position, value in enumerate(args):
        if value.startswith("--config="):
            return value.split("=", 1)[1]
        if value in ("--config", "-c") and position + 1 < len(args):
            return args[position + 1]
    return None


def _describe(found: dict, total: int) -> str | None:
    unconfigured, unmatched = found["unconfigured"], found["unmatched"]
    if unmatched:
        return (
            f"ESLint ignores {len(unmatched)} TypeScript file(s), for example "
            f"{unmatched[0]}: no matching configuration. Add a `files` block for "
            "**/*.ts and **/*.tsx to its eslint.config."
        )
    if unconfigured and len(unconfigured) < total:
        return (
            f"{len(unconfigured)} of {total} file(s) find no eslint.config, for "
            f"example {unconfigured[0]}, so `--all` lints every file with the config "
            "of habit-hooks. Add a root eslint.config, or exclude those files in "
            ".habit-hooks/config.toml."
        )
    return None


def problem(root: str) -> str | None:
    """Return the reason the ESLint coaching is wrong under root, or None."""
    if not _tracks_typescript(root):
        return None
    try:
        scope = habit_scope(root)
        files = [name for name in scope["files"] if name.endswith(LINTABLE)]
        if not any(name.endswith((".ts", ".tsx")) for name in files):
            return None
        request = {"files": files, "config": _config_argument(scope["args"])}
        found = _run(["node", PROBE], root, json.dumps(request))
    except CheckError as error:
        return f"the ESLint config check could not run: {error}"
    return _describe(found, len(files))
