"""Missing habit-sensors detectors for habit_coach.py --check.

habit-sensors names each detector that a clone lacks. It writes the name in
its output as plain text, and the JSON output of some versions holds the same
text. The parser matches the raw text of both streams, so it does not depend on
the JSON shape. The module uses the standard library only.
"""
from __future__ import annotations

import re
import subprocess

SENSOR_PATTERN = re.compile(r"sensor '([^']+)' needs the '[^']+' command, which is not installed")
PACKAGE_PATTERN = re.compile(r"(?<![\w.@/-])([\w.@/-]+) is not installed in this project")
NODE_DETECTORS = frozenset({"eslint", "knip", "jscpd", "ts-morph"})
PYTHON_DETECTORS = frozenset({"ruff", "deptry"})
SENSORS_TIMEOUT = 60


def parse_missing(text: str) -> list[str]:
    """Return the detector names that the habit-sensors text reports as missing, in order.

    A JSON string holds each line as a literal backslash and n, so the text
    turns that pair back into a line break before the match.
    """
    plain = text.replace("\\n", "\n")
    found = [(match.start(), match.group(1)) for match in SENSOR_PATTERN.finditer(plain)]
    found += [(match.start(), match.group(1)) for match in PACKAGE_PATTERN.finditer(plain)]
    names: list[str] = []
    for _, name in sorted(found):
        if name not in names:
            names.append(name)
    return names


def missing_detectors(probe: str, root: str) -> list[str]:
    """Run habit-sensors on probe from root and return the detectors it reports as missing.

    A missing habit-sensors binary, or a run that times out, reports none.
    """
    try:
        result = subprocess.run(
            ["habit-sensors", "--file", probe],
            cwd=root,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            timeout=SENSORS_TIMEOUT,
        )
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return []
    return parse_missing(result.stdout + result.stderr)


def failure_line(names: list[str]) -> str:
    """Return the one check line that names each missing detector and its fix."""
    fixes = []
    if NODE_DETECTORS.intersection(names):
        fixes.append("Run npm ci at the repo root.")
    if PYTHON_DETECTORS.intersection(names):
        fixes.append("Run uv sync --dev, or uv add --dev ruff deptry.")
    if set(names) - NODE_DETECTORS - PYTHON_DETECTORS:
        fixes.append("Install each other detector that habit-sensors names.")
    return (
        f"coaching check failed: these detectors are missing: {', '.join(names)}. "
        f"{' '.join(fixes)} Then run the check again."
    )
