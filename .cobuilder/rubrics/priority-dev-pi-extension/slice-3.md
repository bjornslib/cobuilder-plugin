# Rubric: Slice 3 — Probe extension

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E1
Slice goal: `priority-dev/probes/host-probe` loads in Pi with `pi install` and in OMP with `omp plugin link`. It writes one line to `probe.jsonl` for each stop event, pane draw, key, and question call, and it can hold a question call. Its tests pass
Test command: `cd priority-dev && npm test --workspace probes/host-probe`

## Criteria

### C1 — The tests run through the workspace and pass [CRITICAL]
**Must be true:** `priority-dev/package.json` declares the workspace `probes/host-probe` and a `test` script. The command passes with 0 failures and at least 8 tests.
**Evidence to check:**
- `cd priority-dev && npm test --workspace probes/host-probe`. Read the test count in the output.
- `jq '.workspaces, .scripts.test' priority-dev/package.json`.
- `ls priority-dev/probes/host-probe/tests`. It holds `probe_log`, `events`, `pane`, and `hold` test files and one fake `pi` helper.
**Scoring:**
- 1.0 — pass, 8 or more tests, all four test files present.
- 0.5 — pass with fewer than 8 tests, or one test file is missing.
- 0.0 — a test fails, or the workspace command does not run.

### C2 — The package loads in Pi and in OMP [CRITICAL]
**Must be true:** `priority-dev/probes/host-probe/package.json` names the entry in `pi.extensions`. Both host commands accept the folder, and each host lists it.
**Evidence to check:**
- `pi install ./priority-dev/probes/host-probe` exits 0, and `pi list` names `host-probe`. Remove it after the check with `pi remove ./priority-dev/probes/host-probe`.
- `omp plugin link ./priority-dev/probes/host-probe` exits 0, and `omp plugin list` names it. Unlink after.
- Read `priority-dev/probes/host-probe/records/load-check.txt`. It holds both commands and their output, saved by the GREEN agent.
- If a host cannot start without a model, `pi --version` and `omp --version` still run. A load error in a host is a fail.
**Scoring:**
- 1.0 — both hosts accept and list the package, and the file shows it.
- 0.5 — one host loads, or the file is missing while both commands pass when the validator runs them.
- 0.0 — either command fails.

### C3 — One log line for each stop event, pane draw, key, and question call [CRITICAL]
**Must be true:** with a fake `pi`, each stop event handler (`agent_settled`, `session_stop`, and the turn events it names) appends one `probe.jsonl` line with `at`, `host`, `kind: "stop"`, and `event`. Opening the pane logs `pane`/`open`. Each draw logs `pane`/`render` with the column count. Each key logs `key` with the key id. Each question call logs `ask`/`caught`. An unwritable log path does not throw.
**Evidence to check:**
- Read `tests/probe_log.test.ts`, `events.test.ts`, and `pane.test.ts`. Each asserts the parsed lines, not only a count.
- Mutation: make `logLine` skip lines of one `kind`, run the tests, and confirm a test fails. Restore the file.
- `grep -n "logLine" priority-dev/probes/host-probe/*.ts` shows a call in each handler.
**Scoring:**
- 1.0 — all four kinds are tested on parsed lines, and the mutation fails a test.
- 0.5 — three kinds are tested, or the mutation passes.
- 0.0 — fewer than three kinds are tested.

### C4 — A question call can be held, answered, passed, and left off
**Must be true:** in hold mode, a call of `ask` or `AskUserQuestion` waits until the probe answer key. It then returns the answer and logs `caught`, then `answered` with `elapsedMs`. A hold that fails logs `cut-off` or `error` and lets the host dialog open. In pass mode the call goes on and logs `passed`. With the mode off, the call goes on and nothing is logged. The command `/host-probe hold|pass|off|pane` sets the mode.
**Evidence to check:**
- Read `tests/hold.test.ts`. The hold test resolves the call only after the answer key, and asserts the returned value.
- Mutation: return the answer at once without waiting. A test must fail. Restore the file.
- `grep -n "registerCommand" priority-dev/probes/host-probe/index.ts` and read the mode names.
**Scoring:**
- 1.0 — all four modes and the failure case are tested, and the mutation fails a test.
- 0.5 — hold and pass are tested, but off or the failure case is not.
- 0.0 — no test drives a hold to its answer.

### C5 — The probe stays test equipment, and its README is usable
**Must be true:** no marketplace lists the probe. No file outside `priority-dev/probes/host-probe` and `priority-dev/package.json` names it. The probe imports nothing from `plugins/`, `shared/`, or `priority-dev/src`. Each source file has about 200 lines or fewer. The README names the install steps for both hosts, the log path (`$HOST_PROBE_DIR/probe.jsonl`), and the probe steps for slice 4. The host API names in `index.ts` match the installed type files of Pi and OMP, or the README lists each difference.
**Evidence to check:**
- `grep -rn "host-probe" .claude-plugin priority-dev/.claude-plugin plugins --include=*.json`.
- `grep -n "from '\.\./\.\./\|from \"\.\./\.\./" priority-dev/probes/host-probe -r`.
- `wc -l priority-dev/probes/host-probe/*.ts`.
- Read the README and check each step names a command the validator can type.
**Scoring:**
- 1.0 — all hold.
- 0.5 — one file is over 200 lines, or the README misses the log path or one host.
- 0.0 — a marketplace entry, or an import from `plugins/`, `shared/`, or `priority-dev/src`.

## Regression check
- `uv run --project priority-dev pytest priority-dev/tests -q` and `uv run pytest tests -q` still pass.
- `claude plugin test priority-dev/hosts/claude-code` still passes.
- `priority-dev/probes/ask-hold` is unchanged.
- No file under `priority-dev/src`, `plugins/`, or `shared/` changes.

## Out of scope — do not penalise
- Live runs in Pi and OMP, the saved logs, and `probe-record.md` (slice 4). The unit tests and the load check are enough here.
- A real answer to "how many stop events fire per turn" or "can `ask` be held" (slice 4).
- The reader, the core, and any `priority read` call (slices 7 and 10 to 14).
- The `core` and `hosts/pi` workspaces (slices 10 and 12). The workspace list holds only the probe.
- The question tool of the reader (slices 15 and 16).
