# Rubric: Slice 19 — The Pi host by capability

Feature: priority-dev-vision
Epic: priority-dev-vision/E0
Slice goal: Each file of `hosts/pi` sits in `stop_reading/`, `reader_pane/`, `question_hold/`, `draft_sending/`, or `test_support/`, with its test beside it. The root holds only `index.ts`, `engine_ports.ts`, the vendored `core/`, `package.json`, and `README.md`. Every Pi and OMP test passes with no assertion changed
Test command: `cd priority-dev && npm test --workspace hosts/pi`

## Criteria

### C1 — Every test passes with no assertion changed [CRITICAL]
**Must be true:** The Pi package tests pass, and the move changed no `expect(...)` line and removed no test case.
**Evidence to check:**
- Run the test command, and compare the test count with the count at the slice base.
- `git diff -M <slice-base> -- priority-dev/hosts/pi | grep -E '^[-+].*expect\('` finds no changed assertion.
**Scoring:**
- 1.0 — all pass, the same count, and no changed assertion
- 0.5 — all pass, but an assertion line changed for a path only
- 0.0 — a test fails, or the count dropped

### C2 — The root holds only the allowed entries [CRITICAL]
**Must be true:** The root of `priority-dev/hosts/pi/` holds `index.ts`, `engine_ports.ts`, `core/`, `package.json`, `README.md`, and the five package folders. Its only other files are tests of the whole package: a test whose subject is no single file of one package (`03-program-design.md`, E0: "A test of the whole package, such as `index.test.ts`, stays at the root"). No `tests/` folder remains.
**Evidence to check:**
- `ls priority-dev/hosts/pi`
**Scoring:**
- 1.0 — only the allowed entries, and each root test is a whole-package test
- 0.5 — one root source file other than `index.ts` and `engine_ports.ts`, or one root test that tests a single file of one package
- 0.0 — `tests/` remains, or more than one such extra file

### C3 — Each package follows the naming rules
**Must be true:** Each folder is a noun phrase of one to three words. Each holds seven code files or fewer, not counting tests. Each test sits beside the file that it tests.
**Evidence to check:**
- `for d in priority-dev/hosts/pi/*/; do ls $d | grep -v '\.test\.ts$' | wc -l; done`
- Pick three tests and check that each sits beside its file.
**Scoring:**
- 1.0 — all three rules hold
- 0.5 — one package has eight or nine code files
- 0.0 — a layer folder name, or tests kept apart

### C4 — Pi still loads the package
**Must be true:** `package.json` still names `./index.ts` under `pi.extensions`, and the vendored core test still passes.
**Evidence to check:**
- Read `package.json`.
- `cd priority-dev && npm test --workspace core`
**Scoring:**
- 1.0 — both
- 0.5 — the manifest is right, but the core test was not run
- 0.0 — the manifest changed, or the core test fails

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: `priority-dev/hosts/pi/`, and the evidence file of this slice.

## Out of scope — do not penalise

- Any change of behaviour or text in the reader pane or the question hold
- The Claude Code host adapter
- The Durable host adapter: E1 to E10
