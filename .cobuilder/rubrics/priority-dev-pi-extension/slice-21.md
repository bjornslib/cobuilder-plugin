# Rubric: Slice 21 — E5 the Claude Code plugin reads with one command

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E5
Slice goal: The plugin runs each stop through `priority read` and the core's one-command read. The two-command read and the three re-export files are gone. The plugin tests import from the core and pass. A reading in Claude Code shows the same card and draft as before for the golden readings, and carries `host`, `dialect`, and `score_holds`
Test command: `cd priority-dev && npm test --workspaces && cd .. && claude plugin test priority-dev/hosts/claude-code`

Run every command from the repo root of the worktree. `<base>` is the slice base sha that the main agent recorded before RED. `<s11>` is the sha at the end of slice 11.

## Criteria

### C1 — One process call per stop [CRITICAL]
**Must be true:** each stop runs `priority read <session-file>` once through the process port. No `digest` call and no `interpret` call remains in the plugin, and no `--dialect` flag is passed. A non-zero exit and a non-JSON output each give a failed Reading with an error that names the command, as the two-command read did. A question stop reads the same way.
**Evidence to check:**
- `claude plugin test priority-dev/hosts/claude-code` passes, including `reader.test.ts`, `running.test.ts`, `reload.test.ts`, and the `ask*.test.ts` files.
- `rg -n "priority['\"],\s*['\"](digest|interpret)|\bdigest\b.*\binterpret\b" priority-dev/hosts/claude-code/hooks` prints no two-command path. A mention in a comment alone is allowed.
- The fake `ProcessPort` logs one call per stop: an argv of `uv`, `run`, `priority`, `read`, and the session file, and no dialect argument. Read `reader.test.ts` for that assertion.
- Mutation: restore the second call (a `digest` call then a `read` call). A test must fail. Restore the file.
**Scoring:**
- 1.0 — one call tested, the failure cases tested, and the mutation fails a test.
- 0.5 — the happy path is tested, but the failed-read case or the argv assertion is missing.
- 0.0 — two commands remain, or no test counts the calls.

### C2 — The read comes from the core's one-command read [CRITICAL]
**Must be true:** `hooks/reader.ts` calls the core's `readWithOneCommand` from `core/queue_reader`. The plugin holds no argv builder of its own, and `hooks/engine_ports.ts` still turns `$.process`, `$.store`, and `$.clock` into the three ports. The core still imports no host engine, and `reader.ts` stays near 200 lines or fewer.
**Evidence to check:**
- `rg -n "readWithOneCommand" priority-dev/core priority-dev/hosts/claude-code` shows the definition in `core/queue_reader` and one use in `hooks/reader.ts`.
- `rg -n "uv run|'digest'|'interpret'" priority-dev/hosts/claude-code/hooks` prints nothing.
- `rg -n "Date\\.now|new Date\\(|child_process|node:fs|Bun\\.|process\\.env" priority-dev/core --glob '!node_modules' --glob '!*.test.ts' --glob '!golden_readings/load_golden.ts'` prints nothing.
- `wc -l priority-dev/hosts/claude-code/hooks/reader.ts` is near 200 lines or fewer.
**Scoring:**
- 1.0 — all four checks hold.
- 0.5 — the core call is used, but the plugin keeps an argv builder or a global call.
- 0.0 — the plugin builds its own `priority read` call, or the core reaches a host engine.

### C3 — The two-command read and the three re-export files are gone
**Must be true:** `hooks/draft.ts`, `hooks/labels.ts`, and `hooks/names.ts` do not exist. No module under `hooks/` re-exports the card logic. Every test that imported those paths imports `../core/cards_generation/...` instead, and the card, draft, and plain-name functions come from the core only.
**Evidence to check:**
- `test ! -e priority-dev/hosts/claude-code/hooks/draft.ts && test ! -e priority-dev/hosts/claude-code/hooks/labels.ts && test ! -e priority-dev/hosts/claude-code/hooks/names.ts` passes.
- `rg -n "from ['\"].*hooks/(draft|labels|names)" priority-dev/hosts/claude-code` prints nothing.
- `rg -n "core/cards_generation" priority-dev/hosts/claude-code/tests` shows the new import paths.
**Scoring:**
- 1.0 — the three files are gone and every import points at the core.
- 0.5 — one file remains, or one test still imports a removed path through a shim.
- 0.0 — the re-export files stay, or the plugin holds a second copy of the card text.

### C4 — The tests change only in imports and call counts, and pass [CRITICAL]
**Must be true:** `claude plugin test priority-dev/hosts/claude-code` passes with 0 failures. The summed test count equals the count at `<s11>`, and no test is removed, skipped, or weakened. The changed lines are import lines and the fake `ProcessPort` expectations (the argv and the call count). Every assertion of what a person sees stays: the card text, the priority name, the `needs you` mark, the draft text, and the `score unproven` tag.
**Evidence to check:**
- `git diff <s11> -- priority-dev/hosts/claude-code/tests` and read each hunk: an import line, an argv, or a call count only.
- The summed count of `rg -c "^\\s*(test|it)(\\.skip|\\.todo|\\.only)?\\(" priority-dev/hosts/claude-code/tests` equals the sum at `<s11>` (`git grep -c ... <s11> -- priority-dev/hosts/claude-code/tests`).
- `rg -n "needs you|score unproven|Continue\\." priority-dev/hosts/claude-code/tests` still finds the assertions of what a person sees.
**Scoring:**
- 1.0 — the diff holds only imports and call expectations, the count matches, and the suite passes.
- 0.5 — one card or draft assertion changed, with a stated reason, and the suite passes.
- 0.0 — a test is removed or skipped, a card assertion is weakened, or the suite fails.

### C5 — Golden parity, and the Reading carries `host`, `dialect`, and `score_holds`
**Must be true:** for every golden reading, the card and the draft that Claude Code shows equal `expected.card` and `expected.draft`, as they did before this slice. The Reading that the plugin stores from `priority read` carries `host`, `dialect`, and `score_holds`, and the `score unproven` tag shows only when `score_holds` is false. The three fields stay optional, so an older stored Reading still loads.
**Evidence to check:**
- `hosts/claude-code/tests/golden.test.ts` passes with no edit to its expected values, and reads every file of `priority-dev/core/golden_readings`.
- `rg -n "host\\?|dialect\\?|score_holds\\?" priority-dev/hosts/claude-code/types/index.d.ts` shows the three optional fields.
- A test asserts that a Reading from `priority read` carries all three fields, and that the tag shows only for `score_holds: false`.
**Scoring:**
- 1.0 — the golden test passes unchanged and the three fields are tested.
- 0.5 — the golden test passes, but the three fields have no test.
- 0.0 — a golden card or draft changed, or a field is required.

## Regression check
- All tests that passed before this slice pass: `cd priority-dev && npm test --workspaces`, `claude plugin test priority-dev/hosts/claude-code`, `uv run --project priority-dev pytest priority-dev/tests -q`, and `uv run pytest tests -q`.
- What a person sees in the Claude Code pane does not change.
- Files outside the slice scope stay unchanged, except `priority-dev/hosts/claude-code/hooks/reader.ts`, the three deleted re-export files, the plugin tests, and `priority-dev/hosts/claude-code/.claude-plugin/plugin.json`.

## Out of scope — do not penalise
- The Pi package, its stop hook, its ports, and its pane (slices 12 to 14), and the question hook of Pi and OMP (slices 15 and 16).
- The Python `priority read` itself, its dialect detection, and its brief budget (E3).
- `core/policy_execution`, `evaluate`, and `priority-policy.json` (slice 18).
- The orchestrator (slices 19 and 20).
- Moving `ask.ts`, `hold.ts`, and `question.tsx` onto the core: that is a later decision.
- Any change to the install settings, the pane layout, or the reader switch.
