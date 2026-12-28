# Restart tests

These scripts drive `pi --mode rpc` against a local stub model, stop it in
different ways, and print what survives. `../restore-and-resume.md` holds the
results from 2026-12-26 with Pi 1.11.0. No script calls a real model.

To run the tests, you need `pi`, `python3`, `pgrep`, and, for the sandbox test,
`bwrap`.

```
export LAB_DIR=$(mktemp -d)
PYTHONDONTWRITEBYTECODE=1 python3 stub.py 8765 "$LAB_DIR/requests.jsonl" &
PYTHONDONTWRITEBYTECODE=1 python3 kill_tests.py    # kill in a tool call, resume, kill in a stream
PYTHONDONTWRITEBYTECODE=1 python3 more_tests.py    # sandbox kill, orderly stop, missing model
PYTHONDONTWRITEBYTECODE=1 python3 title_test.py    # the process name of Pi
PYTHONDONTWRITEBYTECODE=1 python3 marker_test.py   # stop by environment mark
kill %1
```
