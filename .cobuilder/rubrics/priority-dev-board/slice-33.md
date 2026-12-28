# Rubric: Slice 33 — Team leads run on the machine of the host

Feature: priority-dev-board
Epic: priority-dev-board/E9
Slice goal: On the studio, a sandboxed lead meets a goal with no ssh to itself, and its environment names no host key. One scenario still passes over ssh.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core --workspace probes/board_seat`

## Criteria

### C1 — The machine interface has one contract [CRITICAL]
**Must be true:** Running a command, starting a process, and making a folder behave the same on a stand-in and on a real local pi-env daemon: output, exit code, timeout, and a folder that cannot be made throws.
**Evidence to check:**
- Run the machine tests.
- Check that one of them starts the real daemon.
**Scoring:**
- 1.0 — both pass the same contract
- 0.5 — only one of the two is tested
- 0.0 — no contract test

### C2 — A team lead gets no variable of the Durable host [CRITICAL]
**Must be true:** With the local connection, a variable set in the host process is absent in a started program. Only the home folder, the path, and locale variables pass.
**Evidence to check:**
- Run the test that sets a marker variable and reads the environment of the program.
- Break it in a scratch copy (start the daemon without the clean environment) and see the test fail.
**Scoring:**
- 1.0 — proven by a test that fails on the break
- 0.5 — holds, with no test that fails on the break
- 0.0 — a host variable reaches the program

### C3 — The team lead setting is local or ssh
**Must be true:** `--team-leads` takes `local` or `ssh:<name>`. `local` without `--sandbox` is refused. `lightning` is no longer a value, and each caller uses the new form. `--home` sets the folder that the fixed `$HOME/priority-dev-vision` fallbacks used. Production code imports nothing from `probes/`.
**Evidence to check:**
- Run the host flag tests.
- `grep -rn "probes/" priority-dev/hosts/durable --include=*.ts` outside test files.
**Scoring:**
- 1.0 — each part holds
- 0.5 — one part fails
- 0.0 — the old form remains

### C4 — The live run shows it [CRITICAL]
**Must be true:** On the studio, a host with `--team-leads local` starts a sandboxed team lead that meets a goal. The record shows the variable names of the lead: no model key, bot token, page token, or Lightning login. It shows one scenario that passes over ssh.
**Evidence to check:**
- Read docs/plans/priority-dev-board/live-e9/slice-33-record.md: the command, the output, and the times of the run.
- Check that no key, token, or secret value is in the record.
**Scoring:**
- 1.0 — the record holds output of a real run that shows each part
- 0.5 — the record shows part of it, or states it with no output
- 0.0 — no record, or a run with a stand-in model

## Regression check

- All tests that passed before this slice must still pass.

## Out of scope — do not penalise

- The harness adapter (slice 34)
- Starting with the studio (slice 35)
- Sleep and stop (slice 37)
