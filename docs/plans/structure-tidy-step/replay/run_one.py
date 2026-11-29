"""Run one tidy replay: the seed, six GREEN slices, tidy steps when on, and three follow-on tasks.

Usage: uv run python docs/plans/structure-tidy-step/replay/run_one.py <on|off> <run number>
Writes runs/<cond>-<n>/ beside this file: the seed repo, the transcripts, and result.json.
"""
import argparse
import json
import shutil
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parents[3]
PLUGIN = REPO_ROOT / "plugins" / "implement"
EVIDENCE = REPO_ROOT / "shared" / "structure_evidence.py"
MAKE_SEED = HERE / "make_seed.py"
sys.path.insert(0, str(HERE))
from tasks import FOLLOW_ONS, SLICES  # noqa: E402

CONDITIONS = ("on", "off")
MAX_TIDY_IN_A_ROW = 2
TIMEOUT = {"green": 1800, "tidy": 1200, "follow": 1200}
TOKEN_FIELDS = ("input_tokens", "output_tokens", "cache_creation_input_tokens", "cache_read_input_tokens")
TOOLS = ["Read", "Grep", "Glob", "Write", "Edit", "Bash(uv run:*)", "Bash(python3:*)", "Bash(ls:*)",
         "Bash(cat:*)", "Bash(mkdir:*)", "Bash(mv:*)", "Bash(git mv:*)", "Bash(git status:*)",
         "Bash(git diff:*)", "Bash(git log:*)", "Bash(rm:*)", "Bash(touch:*)"]

GREEN_PROMPT = """You are the GREEN role for slice {n} of a small build. There is no plan folder, no rubric, and no feedback file in this repo, so skip those steps of your role.

Task: {spec}

RED already wrote the failing test tests/test_slice_{n}.py. Make it pass with the smallest good change. Do not edit any test file. Before you finish, run `uv run --with pytest pytest tests -q`. The tests of the earlier slices must keep passing. Do not commit. End with a short GREEN report."""

TIDY_PROMPT = """You are the GREEN role in tidy mode after slice {n} of a small build. There is no plan folder, no rubric, and no feedback file in this repo, so skip those steps of your role.

Tidy mode: the tests pass before you start. Change code only for the findings below, and only in the paths they name. Change no behaviour. You may change code of earlier slices for these findings. Do not edit any test file. Do not commit.

Findings:
{findings}

Run `uv run --with pytest pytest tests -q` after your changes. Report the files you changed, the test count, the assertion count, and a short GREEN report."""

FOLLOW_PROMPT = """You maintain this Python repo. Do this task, then run `uv run --with pytest pytest tests -q` and keep the existing tests passing. You may change code anywhere, but do not edit the existing test files.

Task: {spec}"""


def parse_args(argv):
    parser = argparse.ArgumentParser(description="Run one tidy replay.")
    parser.add_argument("condition", choices=CONDITIONS, help="on runs the tidy steps, off never does")
    parser.add_argument("run", type=int, help="the run number, which names the run folder")
    return parser.parse_args(argv)


def write_result(run_dir, measured):
    """Write result.json in run_dir, with the follow-on resolve rate added to the measures."""
    result = dict(measured)
    outcomes = list(result["follow_on_results"])
    result["follow_on_resolve_rate"] = sum(bool(item) for item in outcomes) / len(outcomes) if outcomes else None
    Path(run_dir).mkdir(parents=True, exist_ok=True)
    (Path(run_dir) / "result.json").write_text(json.dumps(result, indent=1))
    return result


def git(cwd, *args, check=True):
    return subprocess.run(["git", *args], cwd=cwd, check=check, capture_output=True, text=True).stdout.strip()


def commit(repo, message):
    git(repo, "add", "-A")
    git(repo, "commit", "-qm", message, check=False)


def seed_tests_pass(cwd):
    proc = subprocess.run([sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider", "tests"],
                          cwd=cwd, capture_output=True, text=True, check=False)
    return proc.returncode == 0


def tokens_of(transcript):
    """Sum the usage of the final result line of a stream-json transcript."""
    final = {}
    for line in Path(transcript).read_text().splitlines():
        try:
            event = json.loads(line)
        except json.JSONDecodeError:
            continue
        if event.get("type") == "result":
            final = event
    usage = final.get("usage") or {}
    return sum(int(usage.get(field) or 0) for field in TOKEN_FIELDS)


def green_body():
    """Return the body of the GREEN agent file, without its front matter.

    The print mode of this claude build lists no plugin agents, so --agent fails. The GREEN
    role text is passed as an appended system prompt instead.
    """
    text = (REPO_ROOT / "plugins" / "implement" / "agents" / "green.md").read_text()
    if text.startswith("---\n"):
        text = text.split("\n---\n", 1)[1]
    return text.strip()


def claude(cwd, prompt, out, timeout, *, plugin=True, green=False):
    cmd = ["claude", "-p"]
    if plugin:
        cmd += ["--plugin-dir", str(PLUGIN)]
    if green:
        cmd += ["--append-system-prompt", green_body()]
    cmd += ["--model", "haiku", "--effort", "high", "--permission-mode", "acceptEdits",
            "--output-format", "stream-json", "--verbose", "--allowedTools", *TOOLS]
    start = time.time()
    try:
        with open(out, "w") as fh:
            exit_code = subprocess.run([*cmd, "--", prompt], cwd=cwd, stdout=fh, stderr=subprocess.STDOUT,
                                       stdin=subprocess.DEVNULL, timeout=timeout, check=False).returncode
    except subprocess.TimeoutExpired:
        exit_code = "timeout"
    return {"exit": exit_code, "seconds": round(time.time() - start), "tokens": tokens_of(out)}


def in_scope_findings(repo, out, base, epic_base):
    """Run the evidence packet of one slice, and keep the findings in the epic scope."""
    subprocess.run(["uv", "run", str(EVIDENCE), "--base", base, "--epic-base", epic_base, "--out", str(out)],
                   cwd=repo, check=True, capture_output=True, text=True)
    packet = json.loads(Path(out).read_text())
    return [item for item in packet["findings"] if item.get("in_epic_scope") is True]


def run_green(repo, run_dir, index, spec, test):
    (repo / "tests" / f"test_slice_{index}.py").write_text(test)
    commit(repo, f"RED {index}")
    info = claude(repo, GREEN_PROMPT.format(n=index, spec=spec), run_dir / f"green-{index}.jsonl",
                  TIMEOUT["green"], green=True)
    commit(repo, f"GREEN {index}")
    return {**info, "tests_pass": seed_tests_pass(repo)}


def run_tidy(repo, run_dir, index, findings):
    """Run GREEN in tidy mode. Keep its commit when the seed tests pass, and undo it when they fail."""
    lines = "\n".join(f"- {item['signal']} in {item['path']}" for item in findings)
    info = claude(repo, TIDY_PROMPT.format(n=index, findings=lines), run_dir / f"tidy-{index}.jsonl",
                  TIMEOUT["tidy"], green=True)
    passed = seed_tests_pass(repo)
    if passed:
        commit(repo, f"TIDY {index}")
    else:
        git(repo, "reset", "-q", "--hard", "HEAD")
        git(repo, "clean", "-fdq")
    return {**info, "findings": len(findings), "tests_pass": passed}


def run_slice_loop(repo, run_dir, condition, epic_base):
    rows, in_a_row = [], 0
    for index, (spec, test) in enumerate(SLICES, 1):
        base = git(repo, "rev-parse", "HEAD")
        row = {"slice": index, "slice_base": base, **run_green(repo, run_dir, index, spec, test), "tidy": []}
        if condition == "on":
            findings = in_scope_findings(repo, run_dir / f"evidence-{index}.json", base, epic_base)
            row["in_scope_findings"] = len(findings)
            if findings and in_a_row < MAX_TIDY_IN_A_ROW:
                row["tidy"].append(run_tidy(repo, run_dir, index, findings))
                in_a_row += 1
            else:
                row["escalated"] = bool(findings)
                in_a_row = 0
        rows.append(row)
    return rows


def run_follow_ons(repo, run_dir):
    results = []
    for number, (spec, hidden) in enumerate(FOLLOW_ONS, 1):
        work = run_dir / f"follow-{number}"
        git(run_dir, "clone", "-q", str(repo), str(work))
        info = claude(work, FOLLOW_PROMPT.format(spec=spec), run_dir / f"follow-{number}.jsonl",
                      TIMEOUT["follow"], plugin=False)
        (work / "tests" / f"test_follow_{number}.py").write_text(hidden)
        results.append({"follow_on": number, **info, "pass": seed_tests_pass(work)})
    return results


def summarise(condition, run, slices, follow):
    tidy = [step for row in slices for step in row["tidy"]]
    return {
        "condition": condition,
        "run": run,
        "slices_passed": sum(row["tests_pass"] for row in slices),
        "follow_on_results": [item["pass"] for item in follow],
        "tidy_slices": len(tidy),
        "tidy_seconds": sum(step["seconds"] for step in tidy),
        "tidy_tokens": sum(step["tokens"] for step in tidy),
        # The --agent flag fails in print mode with this claude build, so the GREEN body is appended.
        "green_agent": "appended system prompt",
        "slices": slices,
        "follow_ons": follow,
    }


def run_replay(args):
    run_dir = HERE / "runs" / f"{args.condition}-{args.run}"
    if run_dir.exists():
        shutil.rmtree(run_dir)
    run_dir.mkdir(parents=True)
    repo = run_dir / "repo"
    subprocess.run([sys.executable, str(MAKE_SEED), str(repo), args.condition], check=True,
                   capture_output=True, text=True)
    epic_base = git(repo, "rev-parse", "HEAD")
    slices = run_slice_loop(repo, run_dir, args.condition, epic_base)
    follow = run_follow_ons(repo, run_dir)
    return write_result(run_dir, summarise(args.condition, args.run, slices, follow))


def main(argv=None):
    args = parse_args(sys.argv[1:] if argv is None else argv)
    result = run_replay(args)
    keys = ("condition", "run", "slices_passed", "follow_on_results", "follow_on_resolve_rate", "tidy_slices")
    print(json.dumps({key: result[key] for key in keys}))


if __name__ == "__main__":
    main()
