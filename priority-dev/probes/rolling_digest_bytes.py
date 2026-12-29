"""The model input of short stops before and after the slice, compared by hash. No real model call.

`check` runs this file two times as a child: with the source of BEFORE from a temp copy, and with the source of the
worktree. Each child reads the same cut session files with a fixed stub model, and prints the hash of every model
input. Run it with the environment of the probe set.
"""
from __future__ import annotations

import hashlib
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BEFORE = "3e01deea"
DIGEST = {"ran": "fixed", "result": "fixed", "open_items": [], "decisions": []}


def inputs(files: list[str]) -> list[dict]:
    """In a child: the hash and size of each model input of `read_session` on each file."""
    from dspy.utils.dummies import DummyLM

    from priority import interpreter
    from priority.reading.read_session import read_session

    interpreter.digest_lm = lambda *a, **k: DummyLM([{"digest": json.dumps(DIGEST)}] * 4)
    interpreter.interpreter_lm = lambda *a, **k: DummyLM([{"status": "done"}] * 4)
    found = []
    for name in files:
        with tempfile.TemporaryDirectory() as folder:
            read_session(Path(name), None, Path(folder), None, None)
            rows = [json.loads(line) for line in (Path(folder) / "calls.jsonl").read_text().splitlines()]
        found.append({"stages": [row["stage"] for row in rows],
                      "hashes": [row["prompt_hash"] for row in rows],
                      "chars": [len(row["rendered_input"]) for row in rows]})
    return found


def _child(source: Path, files: list[str]) -> list[dict]:
    env = {**os.environ, "PYTHONPATH": str(source)}
    done = subprocess.run([sys.executable, __file__, *files], env=env, capture_output=True, text=True, check=True)
    out = json.loads(done.stdout.strip().splitlines()[-1])
    if not out["source"].startswith(str(source.resolve())):
        raise RuntimeError(f"the child imported {out['source']}, not {source}")
    return out["inputs"]


def check(files: list[str]) -> list[dict]:
    """One row for each file: the stages, the input sizes, and whether both sources sent the same bytes."""
    with tempfile.TemporaryDirectory() as folder:
        archive = subprocess.run(["git", "-C", str(ROOT), "archive", BEFORE, "src"], capture_output=True, check=True)
        subprocess.run(["tar", "-x", "-C", folder], input=archive.stdout, check=True)
        before = _child(Path(folder).resolve() / "src", files)
    after = _child(ROOT / "src", files)
    return [{"stages": new["stages"], "chars": new["chars"], "equal": old["hashes"] == new["hashes"]}
            for old, new in zip(before, after)]


if __name__ == "__main__":
    import priority

    print(json.dumps({"source": str(Path(priority.__file__).resolve()), "inputs": inputs(sys.argv[1:])}))
