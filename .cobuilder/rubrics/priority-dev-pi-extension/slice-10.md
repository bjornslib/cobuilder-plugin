# Rubric: Slice 10 — E5 cards and drafts from the core

Feature: priority-dev-pi-extension
Epic: priority-dev-pi-extension/E5
Slice goal: `priority-dev/core/cards_generation` gives the card view and the draft text. Every golden reading in `core/golden_readings` gives its expected card and draft in the core tests and in the Claude Code plugin tests. The 25 Claude Code test files pass unchanged
Test command: `cd priority-dev && npm test --workspaces && cd .. && claude plugin test priority-dev/hosts/claude-code`

Run every command from the repo root of the worktree unless it says otherwise. `<base>` is the slice base sha that the main agent recorded before RED.

## Criteria

### C1 — The core stands alone, with no host engine
**Must be true:** `priority-dev/core` has no import of the Claude Code engine, of a UI library, or of a Pi or OMP package. It uses no engine global such as `$.store`, `$.ui`, or `$.process`. Its `package.json` lists no host package as a dependency. Its tests run in the `core` workspace with no host installed.
**Evidence to check:**
- `rg -n "from ['\"](claude-code|react|ink|@earendil-works|@oh-my-pi)" priority-dev/core --glob '!node_modules'` prints nothing.
- `rg -n "\\$\\.(store|ui|process|clock|prompt|fs|session)" priority-dev/core --glob '!node_modules'` prints nothing.
- `cd priority-dev && npm test --workspace core` passes with at least one test for each module in `core/cards_generation`.
**Scoring:**
- 1.0 — no match, and the core tests pass.
- 0.5 — one engine type import remains, or a module has no test.
- 0.0 — an engine call or an engine import in the core, or the core tests fail.

### C2 — Golden readings drive the card and the draft in both hosts [CRITICAL]
**Must be true:** `priority-dev/core/golden_readings/` holds one TypeScript module (`<name>.ts`, a plain `export default`) for each of these cases: a turn end (a reply, a `continue_until`, and a decide step with a pick), a question stop, an abstain, a notify-only reading, a failed reading, a reading with `score_holds: false`, and a reading with no digest. Each module holds a Reading, a selection of steps, picks and text, the expected card view, and the expected draft text. `load_golden.ts` imports every module statically (the plugin test engine refuses `node:fs` and `.json`), and a core test fails when a module of the folder is missing from `load_golden.ts`, so a new file cannot be skipped silently. The core test makes `cardView(...)` equal the expected card and `draftOf(...)` equal the expected draft. The plugin test draws each reading with the plugin's own card code and finds the same status text, priority name, `needs you` mark, step numbers and names, open items, and draft text. The card of the `score_holds: false` reading shows the tag `score unproven` in both tests, and a reading without `score_holds` shows no tag. The expected values are written by hand: no script or test writes a golden file.
(Rewritten 2026-11-30 after the engineer's decision in epic-E5-design.md Risk 1: vendored core, `.ts` golden readings.)
**Evidence to check:**
- `ls priority-dev/core/golden_readings/*.ts` and read each module for the seven cases.
- Add a dummy module to `core/golden_readings/` without listing it in `load_golden.ts`: a core test fails. Remove it.
- `rg -n "writeFile|writeFileSync" priority-dev/core priority-dev/hosts/claude-code/tests/golden.test.ts` finds no write to `core/golden_readings`.
- Mutation: change one character of a draft string in `core/cards_generation/draft_text.ts` (for example `Continue.`). The core test and `golden.test.ts` must both fail. Restore the file.
- Mutation: change `expected.draft.text` in one golden file. Both tests must fail. Restore the file.
- Each draft string of the turn-end file also appears in `priority-dev/hosts/claude-code/tests/draft.test.ts` or in `docs/architecture/designs/priority-dev-pi-extension/contracts.md`, so the golden file was not copied from the code.
**Scoring:**
- 1.0 — all seven files exist, both hosts read them by glob, both mutations fail both tests, and the tag cases are true.
- 0.5 — one host reads the files, or one of the seven cases is missing, or one mutation passes in one host.
- 0.0 — no golden file, or a host test that does not read them.

### C3 — The 25 plugin test files pass unchanged [CRITICAL]
**Must be true:** `hosts/claude-code/tests/` holds the same 25 files as at the end of E0, with no changed line, plus one new file, `golden.test.ts`. No test is removed, skipped, or weakened. The test count equals the count before the slice, plus the golden cases. "Unchanged" allows no edit of any line of the 25 files, including import lines. The paths `hooks/draft`, `hooks/labels`, and `hooks/names` still export the same names.
**Evidence to check:**
- `git diff --name-status <base> -- priority-dev/hosts/claude-code/tests` lists only `A .../golden.test.ts`.
- `git diff --stat <base> -- priority-dev/hosts/claude-code/tests` shows no other file.
- `rg -c "^\\s*(test|it)(\\.skip|\\.todo|\\.only)?\\(" priority-dev/hosts/claude-code/tests` summed over the 25 files equals the sum at `<base>` (`git grep -c ... <base> -- priority-dev/hosts/claude-code/tests`).
- `claude plugin test priority-dev/hosts/claude-code` passes with 0 failures.
**Scoring:**
- 1.0 — the diff lists only `golden.test.ts`, the counts match, and the suite passes.
- 0.5 — only import lines of existing files changed, with a stated reason, and the suite passes.
- 0.0 — an assertion changed, a test was removed or skipped, or the suite fails.

### C4 — One source for the moved logic
**Must be true:** the plain names, the answer labels, the draft text, the selection changes, and the card data come from `priority-dev/core/cards_generation` only. The plugin's `hooks/draft.ts`, `hooks/labels.ts`, and `hooks/names.ts` hold only re-exports of the core. `act.ts`, `card.tsx`, `keys.tsx`, and `band.tsx` call the core for text and state. No second copy of the name tables or the label list remains in the plugin.
**Evidence to check:**
- `wc -l priority-dev/hosts/claude-code/hooks/{draft,labels,names}.ts` and read each: only `export ... from '../core/cards_generation/...'` lines and comments.
- `rg -n "new Map\\(\\[|const LABELS|const SILENT" priority-dev/hosts/claude-code/hooks` prints nothing.
- `rg -n "cardView|draftOf|actAfter|markAfter" priority-dev/hosts/claude-code/hooks` shows calls from `card.tsx` or `act.ts`.
**Scoring:**
- 1.0 — all three checks hold.
- 0.5 — a re-export file also holds logic, or one table is copied.
- 0.0 — the core is a copy, and the plugin still holds its own logic.

### C5 — The installed copy of the plugin works [CRITICAL]
**Must be true:** `priority-dev/core/` is the one source. `hosts/claude-code/core/` is a committed copy of it with real files (no symlink), written by one sync command. A core test fails when the copy differs from the source in its file list or bytes. A copy of the plugin made the way the install cache stores it passes the plugin tests.
**Evidence to check:**
- `find priority-dev/hosts/claude-code -type l` prints nothing; `diff -r priority-dev/core priority-dev/hosts/claude-code/core` (ignoring `node_modules`) prints nothing.
- Mutation: change one character in `priority-dev/core/cards_generation/draft_text.ts` without syncing: the sync test fails. Restore it.
- Run the sync command named in `priority-dev/package.json` and confirm the diff is still empty.
- `rm -rf /tmp/cc-installed && cp -RL priority-dev/hosts/claude-code /tmp/cc-installed && claude plugin test /tmp/cc-installed` passes with the same test count as in C3.
- `rg -n "from ['\"](\\.\\./){2,}" priority-dev/core --glob '*.ts' --glob '!node_modules'` prints nothing, so no core file reaches above its own folder.
**Scoring:**
- 1.0 — real-file copy in sync, the sync test catches drift, the installed copy passes, and no core file imports from above `core`.
- 0.5 — the copy passes, but drift is not caught by a test, or a core file reaches outside `core`.
- 0.0 — a symlink remains, the copy is missing or stale, or its tests fail.

### C6 — Types, size, and the optional fields
**Must be true:** the three Reading fields `host`, `dialect`, and `score_holds` exist and are optional, so older stored readings and the plugin's own readings stay valid. The core and the plugin type-check with no error. Each new or changed file stays near 200 lines or fewer.
**Evidence to check:**
- `rg -n "score_holds|host\\?|dialect\\?" priority-dev/core/cards_generation/reading.ts`.
- `cd priority-dev/core && npx tsc --noEmit -p .` and `cd priority-dev/hosts/claude-code && npx tsc --noEmit -p .` pass.
- `wc -l priority-dev/core/cards_generation/*.ts priority-dev/hosts/claude-code/hooks/*.ts*` shows no file far over 200 lines.
**Scoring:**
- 1.0 — all three hold.
- 0.5 — one gap, such as one file at 230 lines.
- 0.0 — a type error, or a required field that breaks the plugin's own Reading.

## Regression check
- All tests that passed at the end of E0 pass: `uv run --project priority-dev pytest priority-dev/tests -q` and `uv run pytest tests -q`.
- The behaviour of the Claude Code pane does not change for a reading that has no `score_holds`.
- Files outside the slice scope stay unchanged: `priority-dev/src/`, `priority-dev/probes/`, `plugins/`, and the hook files `ask.ts`, `hold.ts`, `question.tsx` (except an import path that a moved name forces).

## Out of scope — do not penalise
- The reader queue, the pending record, the process runner, and `core/host_ports.ts` (slice 11).
- `engine_ports.ts`, the boundary records, and the plugin version bump (slice 11).
- The Pi package and its pane (slices 12 to 14), and the question hook of Pi and OMP (slices 15 and 16).
- `core/policy_execution` and `evaluate` (slice 18).
- The plugin keeps its two commands, `digest` and `interpret`. A move to `priority read` is not part of this slice.
