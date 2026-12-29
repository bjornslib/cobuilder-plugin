"""The rolling digest probe: pick real stops, run the reading as the server does, judge it, and write the report.

Usage (from priority-dev):
  uv run python probes/rolling_digest_report.py run [--limit N] [--concurrency N] [--retry-failed]
  uv run python probes/rolling_digest_report.py bytes
  uv run python probes/rolling_digest_report.py report

`run` needs OPENROUTER_API_KEY (reader and reference) and INCEPTION_LABS_API_KEY (judge) in the environment. It keeps
one result for each stop in probes/rolling_digest_runs/ (untracked), and a later run does only the missing ones.
`run` and `bytes` also write probes/rolling-digest-data.json, and `report` computes rolling-digest-report.md from
that file alone.
"""
from __future__ import annotations

import argparse
import json
import logging
import os
import sys
import time
import traceback
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

PROBES = Path(__file__).resolve().parent
RUNS = PROBES / "rolling_digest_runs"
RESULTS = RUNS / "results"
DATA = PROBES / "rolling-digest-data.json"
REPORT = PROBES / "rolling-digest-report.md"
sys.path[:0] = [str(PROBES), str(PROBES.parent / "src")]

SETTINGS = {
    "LLM_PROVIDER": "openrouter", "LLM_MODEL": "mistralai/mistral-5-flash",
    "LLM_BASE_URL": "https://openrouter.ai/api/v1",
    "JUDGE_PROVIDER": "inception", "JUDGE_MODEL": "mercury-3", "JUDGE_REASONING_EFFORT": "high",
    "LITELLM_LOCAL_MODEL_COST_MAP": "true",
}


def set_environment() -> None:
    """Name the models before any `priority.interpreter` import, which reads them."""
    os.environ.update(SETTINGS)
    os.environ["LLM_API_KEY"] = os.environ.get("OPENROUTER_API_KEY", "")
    logging.disable(logging.ERROR)  # the warnings of an abstain can hold session text


def _result_path(item: dict) -> Path:
    return RESULTS / f"{item['session']}-{item['stop']:03d}.json"


def _one(item: dict) -> str:
    from rolling_digest_stop import run_stop

    started = time.perf_counter()
    try:
        result = run_stop(item)
    except Exception as error:  # noqa: BLE001 (one bad stop must not end the run)
        frame = traceback.extract_tb(error.__traceback__)[-1]
        result = {key: item[key] for key in ("group", "host", "session", "stop", "brief_chars")}
        result["crash"] = f"{type(error).__name__} at {Path(frame.filename).name}:{frame.lineno}"
    temporary = _result_path(item).with_suffix(".tmp")
    temporary.write_text(json.dumps(result))
    os.replace(temporary, _result_path(item))
    return (f"{item['group']} {item['session'][-8:]} {item['stop']} chars={item['brief_chars']} "
            f"score={result.get('score')} calls={len(result.get('calls', []))} "
            f"{result.get('crash', '')} {time.perf_counter() - started:.0f}s")


def _pending(sample: dict, limit: int | None, retry: bool) -> list[dict]:
    """The stops with no result. `--limit N` takes the first N long stops of the sample and their sessions."""
    stops = sample["stops"]
    if limit:
        picked = {stop["session"] for stop in [s for s in stops if s["group"] == "long"][:limit]}
        stops = [stop for stop in stops if stop["session"] in picked]
    return [stop for stop in stops if not _result_path(stop).exists()
            or retry and "crash" in json.loads(_result_path(stop).read_text())]


def _summed(calls: list[dict]) -> list[dict]:
    """The call rows of one stop, summed by phase, stage, model, and error kind, so the data file stays small."""
    sums: dict[tuple, dict] = {}
    for call in calls:
        key = (call["phase"], call["stage"], call["model"], call["error"])
        row = sums.setdefault(key, {"phase": key[0], "stage": key[1], "model": key[2], "error": key[3], "calls": 0,
                                    "prompt_tokens": 0, "completion_tokens": 0, "seconds": 0.0})
        row["calls"] += 1
        for name in ("prompt_tokens", "completion_tokens", "seconds"):
            row[name] = round(row[name] + call[name], 2)
    return list(sums.values())


def collect(bytes_rows: list[dict] | None = None) -> None:
    """Write the tracked data file from the sample and the results: ids, counts, times, and scores only."""
    from rolling_digest_figures import PRICES

    sample = json.loads((RUNS / "sample.json").read_text())
    old = json.loads(DATA.read_text()) if DATA.exists() else {}
    stops = [json.loads(_result_path(stop).read_text()) for stop in sample["stops"] if _result_path(stop).exists()]
    for stop in stops:
        stop["calls"] = _summed(stop.get("calls", []))
    data = {"pool": sample["pool"], "sampled": len(sample["stops"]), "prices_per_million_tokens": PRICES,
            "bytes": old.get("bytes") if bytes_rows is None else bytes_rows, "stops": stops}
    DATA.write_text(json.dumps(data, separators=(",", ":")) + "\n")


def run(args: argparse.Namespace) -> None:
    from rolling_digest_select import select

    set_environment()
    from rolling_digest_stop import PROGRAM

    if not PROGRAM.is_file():
        raise SystemExit(f"no program file at {PROGRAM.relative_to(PROBES.parent)}: copy it from the reader's machine")
    missing = [name for name in ("OPENROUTER_API_KEY", "INCEPTION_LABS_API_KEY") if not os.environ.get(name)]
    if missing:
        raise SystemExit(f"not set: {', '.join(missing)}")
    RESULTS.mkdir(parents=True, exist_ok=True)
    stops = _pending(select(RUNS / "sample.json"), args.limit, args.retry_failed)
    print(f"{len(stops)} stops to run", flush=True)
    # The longest first, so that one very long session does not run alone at the end.
    stops.sort(key=lambda stop: -stop["brief_chars"])
    with ThreadPoolExecutor(args.concurrency) as threads:
        for number, done in enumerate(as_completed([threads.submit(_one, stop) for stop in stops]), 1):
            print(f"{number}/{len(stops)} {done.result()}", flush=True)
    collect()


def compare_bytes() -> None:
    """Ten short stops of the sample, read by the source before the slice and by the source of the worktree."""
    import tempfile

    from rolling_digest_bytes import check
    from rolling_digest_select import select

    set_environment()
    os.environ["LLM_API_KEY"] = "stub"
    from rolling_digest_stop import cut_at_stop

    short = [stop for stop in select(RUNS / "sample.json")["stops"] if stop["group"] == "short"][:10]
    with tempfile.TemporaryDirectory() as folder:
        files = []
        for number, stop in enumerate(short):
            (Path(folder) / str(number)).mkdir()
            files.append(str(cut_at_stop(Path(stop["path"]), stop["stop"], Path(folder) / str(number))))
        rows = check(files)
    rows = [{"session": stop["session"], "stop": stop["stop"], **row} for stop, row in zip(short, rows)]
    print(f"{sum(row['equal'] for row in rows)} of {len(rows)} equal")
    collect(rows)


def report() -> None:
    from rolling_digest_figures import render

    REPORT.write_text(render(json.loads(DATA.read_text())))
    print(REPORT.read_text())


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="The rolling digest probe.")
    sub = parser.add_subparsers(dest="command", required=True)
    one = sub.add_parser("run")
    one.add_argument("--limit", type=int, default=None, help="Only the first N long stops and their sessions")
    one.add_argument("--concurrency", type=int, default=8)
    one.add_argument("--retry-failed", action="store_true", help="Run again each stop that ended with a crash")
    sub.add_parser("bytes")
    sub.add_parser("report")
    args = parser.parse_args(argv)
    if args.command == "run":
        run(args)
    elif args.command == "bytes":
        compare_bytes()
    else:
        report()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
