# Rubric: Slice 11 — E5 reader queue from the core

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E5
Slice goal: The Claude Code plugin runs each stop through `core/queue_reader`: one reading at a time, the newest waiting stop only, and a pending record that a reload restores. It reaches the process, store, and clock only through `core/host_ports.ts`. The plugin tests pass unchanged, and the boundary records cover `priority-dev/core` and `priority-dev/hosts`
Test command: `cd priority-dev && npm test --workspaces && cd .. && claude plugin test priority-dev/hosts/claude-code`

Run every command from the repo root of the worktree. `<base>` is the slice base sha that the main agent recorded before RED. `<s10>` is the sha at the end of slice 10.

## Criteria

### C1 — One reading at a time, newest waiting stop only [CRITICAL]
**Must be true:** the queue in `core/queue_reader` runs at most one read at once. A stop that arrives while a read runs waits. A newer stop replaces a waiting one, so three stops enqueued during one read give two readings: the first and the newest. The replaced stop gets no reading and its pending record is cleared. A stop that arrives while the reader switch reads off is skipped, and its pending record is cleared. A failed read saves a failed Reading, and the next stop still runs. A question job queues like a turn-end job.
**Evidence to check:**
- `cd priority-dev && npm test --workspace core` passes, with tests in `core/queue_reader/reader_queue.test.ts` that use fake ports and a fake `readStop` that records its start and end.
- A test asserts a maximum concurrency of 1, the dropped stop, the skipped stop, and the order of events `running`, then `saved`.
- Mutation: let `enqueue` start a second read while one runs. A test must fail. Restore the file.
- Mutation: keep every waiting stop instead of the newest. A test must fail. Restore the file.
**Scoring:**
- 1.0 — all cases tested, and both mutations fail a test.
- 0.5 — the order and the newest-only rule are tested, but the switch-off or the failed-read case is not.
- 0.0 — the concurrency limit or the newest-only rule is untested.

### C2 — The pending record survives a reload [CRITICAL]
**Must be true:** the pending record is written before the read starts, and it is cleared only after the Reading is stored. A store that rejects a write or a delete does not stop the reading. After a reload, each stop of this session that is still pending gives a failed Reading, and a stop of another session gives none. With the switch off, a lost stop gets no Reading and its record is cleared. The store keys stay: `readings:<session>`, `pending:<session>:<at>`, `marks:<session>`, `asked:<session>`, `digested:<session>`. The stored Reading gets `n` equal to the list length plus 1.
**Evidence to check:**
- `core/queue_reader/pending_record.test.ts` and `reader_queue.test.ts`: a fake store logs each call, and a test asserts that `set` of the pending key comes before the start of `readStop`, and `delete` comes after the `set` of `readings:<session>`.
- A test of `lostReadings` with two sessions and with the switch off.
- `rg -n "pending:|readings:|marks:|asked:|digested:" priority-dev/core priority-dev/hosts/claude-code/hooks` shows each key string defined once for its use, and the same strings as at `<base>`.
- `claude plugin test priority-dev/hosts/claude-code` passes, including `reload.test.ts`.
**Scoring:**
- 1.0 — the write order, the failed store, the reload cases, and the keys are all tested or proven.
- 0.5 — the write order and the reload are tested, but not the failed store or the switch-off case.
- 0.0 — the reload case is untested, or a key changed.

### C3 — The core reaches process, store, and clock only through the ports
**Must be true:** `core/host_ports.ts` defines `ProcessPort`, `StorePort`, and `ClockPort`. Nothing in `core/queue_reader` or `core/cards_generation` reads the global clock, starts a process, or touches a file. Time comes from `ClockPort`, including the running indicator timer and the `ms` of a Reading. The process runner is `queue_reader/priority_process.ts`, and it gets a `ProcessPort`. The plugin turns `$.process`, `$.store`, and `$.clock` into the three ports in one file, `hooks/engine_ports.ts`.
**Evidence to check:**
- `rg -n "Date\\.now|new Date\\(|setInterval|setTimeout|child_process|node:fs|from ['\"]fs|Bun\\.|process\\.env" priority-dev/core --glob '!node_modules' --glob '!*.test.ts'` prints nothing. A match inside `core/golden_readings/load_golden.ts` is allowed only for reading the golden files.
- `rg -n "\\$\\.process\\.run|\\$\\.clock|\\$\\.store" priority-dev/hosts/claude-code/hooks/engine_ports.ts` shows the mapping.
- `rg -n "process\\.run" priority-dev/hosts/claude-code/hooks` finds `engine_ports.ts` only.
- `test ! -e priority-dev/hosts/claude-code/hooks/cli.ts && test ! -e priority-dev/hosts/claude-code/hooks/pending.ts`.
**Scoring:**
- 1.0 — all four checks hold.
- 0.5 — one global call remains in the core, or `$.process.run` appears in a second plugin file.
- 0.0 — the queue calls the engine or a global process or clock directly.

### C4 — The plugin runs on the queue, and its tests pass unchanged [CRITICAL]
**Must be true:** each stop of the plugin goes through `createReaderQueue`. The plugin still runs `digest` then `interpret` with the same arguments, timeouts, and key handling as before. `runPriority` throws an error that names the command for a non-zero exit and for output that is not JSON. The 25 plugin test files have no changed line since `<base>`, and no test was removed, skipped, or weakened. "Unchanged" allows no edit of any line of the 25 files. The only plugin test file that slice 10 added, `golden.test.ts`, stays.
**Evidence to check:**
- `git diff --name-status <base> -- priority-dev/hosts/claude-code/tests` lists no file, or only `golden.test.ts` when `<base>` is before slice 10.
- The summed test count from `rg -c "^\\s*(test|it)\\(" priority-dev/hosts/claude-code/tests` equals the count at `<s10>`.
- `claude plugin test priority-dev/hosts/claude-code` passes with 0 failures, including `reader.test.ts`, `running.test.ts`, `reload.test.ts`, and the `ask*.test.ts` files.
- `rg -n "createReaderQueue" priority-dev/hosts/claude-code/hooks` shows the use in `reader.ts`.
- `core/queue_reader/priority_process.test.ts`: the argv `uv run priority <args>`, `cwd` is the settings folder, `digest` gets three timeouts within a 600-second limit, and `LLM_API_KEY` is set only when the key is set.
**Scoring:**
- 1.0 — the plugin uses the queue, the diff is empty, the suite passes, and the process tests hold.
- 0.5 — only import lines of existing test files changed, with a stated reason, and the suite passes.
- 0.0 — an assertion changed, a test was removed or skipped, the plugin still has its own queue, or the suite fails.

### C5 — The installed copy of the plugin works with the queue
**Must be true:** `hosts/claude-code/core/` is the committed real-file copy of `priority-dev/core/` (engineer decision, epic-E5-design.md Risk 1), in sync after this slice's core changes, and a plugin copy made the way the install cache stores it passes its tests.
**Evidence to check:**
- `find priority-dev/hosts/claude-code -type l` prints nothing; `diff -r priority-dev/core priority-dev/hosts/claude-code/core` (ignoring `node_modules`) prints nothing.
- `rm -rf /tmp/cc-installed && cp -RL priority-dev/hosts/claude-code /tmp/cc-installed`.
- `ls /tmp/cc-installed/core/queue_reader /tmp/cc-installed/core/host_ports.ts` lists the files.
- `claude plugin test /tmp/cc-installed` passes with the same count as in C4.
- Save the output of the last command in `docs/plans/priority-dev-pi-extension/evidence/slice-11-installed-copy.txt` (the GREEN agent writes it, and Git may ignore it), so the validator can read the result.
**Scoring:**
- 1.0 — the copy has no link, its tests pass, and the output file exists.
- 0.5 — the copy passes, but the output file is missing.
- 0.0 — a symlink remains, the copy is missing or stale, or its tests fail.

### C6 — Boundary records, types, size, and version
**Must be true:** the boundary records cover every file under `priority-dev/core` and `priority-dev/hosts`. The record says that the core imports no host engine and that a host adapter may import the core. It names the new modules of the core and of the plugin. `boundary_check.py` finds no uncovered file. The core and the plugin type-check. Each new or changed file stays near 200 lines or fewer. The plugin version is bumped in `hosts/claude-code/.claude-plugin/plugin.json`, and in the entry of `priority-dev/.claude-plugin/marketplace.json` if that entry has a version.
**Evidence to check:**
- `uv run shared/boundary_check.py --paths $(git ls-files -co --exclude-standard priority-dev/core priority-dev/hosts | grep -v node_modules)` prints no `uncovered:` line. The status of each touched context is `ok` when run before the commit, with `verified_at` set to `<base>`.
- Read `docs/architecture/contexts/cobuilder-priority/boundary.yaml` (and a `priority-core` record if the GREEN agent adds one): a `forbidden_dependencies` entry for host engines in the core, an allowed edge from the host to the core, and a module entry for each of `reader_queue`, `pending_record`, `priority_process`, `ports`, and `engine_ports`.
- `cd priority-dev/core && npx tsc --noEmit -p .` and `cd priority-dev/hosts/claude-code && npx tsc --noEmit -p .` pass.
- `wc -l priority-dev/core/queue_reader/*.ts priority-dev/hosts/claude-code/hooks/*.ts*` shows no file far over 200 lines.
- `git diff <base> -- priority-dev/hosts/claude-code/.claude-plugin/plugin.json` shows a higher version.
**Scoring:**
- 1.0 — all five checks hold.
- 0.5 — one gap, such as a missing module entry or a missing version bump.
- 0.0 — an uncovered file, a type error, or the record does not state the core rule.

## Regression check
- All tests that passed before this slice pass: `uv run --project priority-dev pytest priority-dev/tests -q` and `uv run pytest tests -q`, and the golden tests of slice 10.
- What a person sees in the Claude Code pane does not change.
- Files outside the slice scope stay unchanged: `priority-dev/src/`, `priority-dev/probes/`, `plugins/`, and the hook files `ask.ts`, `hold.ts`, and `question.tsx` (except an import path that a moved name forces).

## Out of scope — do not penalise
- The Pi package, its stop hook, its ports, and its pane (slices 12 to 14).
- The question hook of Pi and OMP (slices 15 and 16).
- `priority read` inside the plugin: the plugin keeps `digest` then `interpret`. `readWithOneCommand` may exist in the core for the Pi package, and its tests are not scored here.
- `core/policy_execution`, `evaluate`, and `priority-policy.json` (slice 18).
- The orchestrator (slices 19 and 20).
