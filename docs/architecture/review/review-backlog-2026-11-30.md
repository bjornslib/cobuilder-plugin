# Review backlog: habit smells and structure findings

Date: 2026-11-30. Commit: `97b792b`. Branch scan base: none. Scan: `habit-sensors --all`, and `structure_evidence.py --repo`.

This backlog covers steps 11 and 12 of architect review mode only. It has no security audit, no score, and no HTML report. The structure findings never change a score (ADR-0049).

## FYI

- Sub agents judged all 996 findings. A second pass re-read 199 of them one by one (every `explicit-any` finding and the test-file size findings), and it changed 161 verdicts. Each finding holds one judgment: `debt`, `accepted`, `false`, or `unverifiable`.
- The judgments are model output. A person has not confirmed them. Use the type tables below to mark what to resolve.
- `habit_smells.py --branch master` reports 0 findings on `master`, because the diff is empty. This scan uses `habit-sensors --all` instead.
- The earlier program `mechanical-smells` has an epic E2 (`remaining-findings`). Several groups below may belong in it.
- Every id (`CM095`, `ST013`) is a position in this run. The ids change on the next run. The record holds the file and line.

## Counts by type

| Type | Findings | debt | accepted | false |
|---|---:|---:|---:|---:|
| non-essential-comment | 414 | 75 | 337 | 2 |
| explicit-any | 157 | 117 | 40 | 0 |
| duplicated-code | 142 | 64 | 73 | 5 |
| oversized-function | 84 | 5 | 77 | 2 |
| oversized-file | 71 | 19 | 50 | 2 |
| structure:twin-name | 23 | 2 | 2 | 19 |
| high-complexity | 21 | 7 | 12 | 2 |
| structure:name-stem-cluster | 18 | 3 | 15 | 0 |
| too-many-parameters | 14 | 4 | 3 | 7 |
| swallowed-exception | 12 | 3 | 6 | 3 |
| unused-import | 10 | 9 | 0 | 1 |
| structure:crowded-folder | 8 | 4 | 4 | 0 |
| unused-variable | 8 | 8 | 0 | 0 |
| structure:duplicate-group | 6 | 3 | 1 | 2 |
| structure:consumer-locality | 3 | 1 | 1 | 1 |
| structure:boundary-edge | 2 | 1 | 1 | 0 |
| structure:generic-name | 2 | 0 | 0 | 2 |
| structure:co-change | 1 | 1 | 0 | 0 |
| **Total** | **996** | **326** | **622** | **48** |

The backlog holds 59 groups for 326 `debt` findings.

## Backlog groups

Effort: S is under 1 hour, M is under a day, L is more. The effort column counts the findings of the group for each size, for example Sx2.

### 1. Correctness and hidden errors

| Group | Findings | Effort | First location | Fix | Ids |
|---|---:|---|---|---|---|
| `report-ste-lint-failures` | 2 | Sx2 | `shared/validate_decision_state.py:147` | Print a warning to stderr with the error, then return an empty list. | SE010, SE011 |
| `fix-inventory-parser` | 1 | Sx1 | `plugins/pr/scripts/extract_story.py:381` | Track indent in the parser, or read inventory.yaml with PyYAML, and test the documented shape. | HC007 |

### 2. Dead code

| Group | Findings | Effort | First location | Fix | Ids |
|---|---:|---|---|---|---|
| `remove-unused-names-in-tests` | 13 | Sx13 | `tests/test_ledger.py:7` | Remove the import. | UI004, UI005, UI006, UI007, UI008, UI009 and 7 more |
| `remove-unused-names-in-artifact-scripts` | 3 | Sx3 | `plugins/artifact/scripts/serve_bundle.py:18` | Remove the import. | UI001, UI002, UV001 |

### 3. Duplicated code

| Group | Findings | Effort | First location | Fix | Ids |
|---|---:|---|---|---|---|
| `share-structure-test-helpers` | 19 | Mx2 Sx17 | `test_slice_loop_script.py:42` | Move the shared helper into tests/_structure_repo_support.py and import it in both test files. | DU109, DU110, DU112, DU113, DU114, DU115 and 13 more |
| `share-stack-cards` | 17 | Mx17 | `architect/skills/architecture/references/stacks/README.md:9` | Move the stack cards to one shared/stacks source, vendor it into both plugins, and keep the swift cards only where needed. | DU003, DU004, DU005, DU006, DU007, DU008 and 11 more |
| `share-resolve-repo` | 8 | Mx7 Sx1 | `artifact/scripts/export_artifact.py:234` | Move resolve_repo into a shared module such as shared/_bundle_meta.py and import it in each script. | DU020, DU021, DU022, DU023, DU024, DU025 and 2 more |
| `share-pr-script-git-helpers` | 6 | Mx4 Sx2 | `pr/scripts/build_diagrams.py:66` | Put one resolve_repo in a shared module, and import it in each script. (low confidence) | DU067, DU069, DU070, DU071, DU072, DU073 |
| `reuse-memory-test-stubs` | 3 | Sx3 | `cobuilder-memory/tests/check.test.ts:6` | Reuse the stubTools helper in check.test.ts and export it for hindsight.test.ts, with the varying tool answers as parameters. (low confidence) | DU036, DU037, DU038 |
| `share-memory-test-helpers` | 3 | Sx3 | `cobuilder-memory/tests/pane.test.ts:30` | Move the shared defaults, SEARCH_HIT, and PAGE stubs into fakes.ts, and import them in both tests. | DU043, DU044, DU045 |
| `dedupe-bd-call-count-test` | 3 | Sx3 | `test_build_index_design_tracker.py:75` | Delete the second test, or move the runner class into a support module and share it. | DU091, DU092, DU093 |
| `reuse-list-only-runner-in-tests` | 2 | Sx2 | `_beads_mapping_support.py:154` | Import ListOnlyRunner from _beads_support and delete the local _ListRunner class. | DU079, DU084 |
| `share-window-payload-parser` | 2 | Sx2 | `artifact/scripts/export_artifact.py:336` | Write one loader that takes the prefix and call it from both functions. | DU027, DU028 |
| `share-fake-gh-test-helper` | 1 | Sx1 | `test_epic_state_in_tracker.py:52` | Move the fake gh setup into a support helper that both tests call. | DU096 |
| `share-marker-names-helper` | 1 | Sx1 | `test_export_artifact_markers.py:48` | Keep one marker_names helper and import it in test_viewer_build.py. | DU097 |

### 4. Folder and name structure

| Group | Findings | Effort | First location | Fix | Ids |
|---|---:|---|---|---|---|
| `split-shell-app-folder` | 3 | Sx3 | `plugins/artifact/viewer/src/shell/app/ChangePaged.tsx` | Move level* files into app/level and railKeys.ts into app/state. | ST026, ST029, ST045 |
| `dedupe-plugin-version-reader` | 2 | Sx2 | `shared/migrate_bundle.py` | Call read_plugin_version from _bundle_meta in place of the local copy. | ST018, ST019 |
| `split-tracker-port-beads-package` | 2 | Mx2 | `shared/tracker_port/__init__.py` | Move the beads files into a beads/ package and re-export the adapter from beads/__init__.py. | ST002, ST004 |
| `remove-legacy-work-board-app` | 2 | Sx2 | `plugins/artifact/viewer/src/App.tsx` | Delete src/App.tsx and src/app/, and the work/ board files that only they use, after a grep. | ST013, ST057 |
| `split-change-folder` | 2 | Mx2 | `plugins/artifact/viewer/src/shell/change/AssessmentAnswer.tsx` | Move the diff* files and the assessment* files into change/diff and change/assessment. | ST020, ST022 |
| `thin-install-command` | 1 | Sx1 | `plugins/cobuilder-full-lifecycle/commands/install.md` | Cut the command body to a short summary and leave the procedure in the setup skill. | ST014 |
| `share-beads-slice-prologue` | 1 | Sx1 | `shared/tracker_port/beads_claim_next.py` | Move the guard and the parent lookup into one helper in beads_rows.py. (low confidence) | ST062 |
| `move-shell-root-tests` | 1 | Mx1 | `plugins/artifact/viewer/src/shell/App.drawer.test.tsx` | Move the integration tests into shell/__tests__ or a tests folder and fix the relative imports. | ST012 |

### 5. Oversized files and functions

| Group | Findings | Effort | First location | Fix | Ids |
|---|---:|---|---|---|---|
| `split-generate-audio-main` | 3 | Mx2 Sx1 | `plugins/pr/scripts/generate_audio.py:115` | Split main into build_parser, collect_entries, and synthesize helpers. | HC008, OF004, SE007 |
| `share-pr-discovery` | 2 | Mx2 | `plugins/pr/scripts/extract_diffs.py` | Move the shared git and PR discovery helpers into one pr_discovery module that extract_diffs and extract_story import. | FL018, FL019 |
| `split-structure-tests-onto-shared-helpers` | 2 | Mx2 | `tests/test_structure_boundary.py` | Move the repeated git and tree helpers into _structure_repo_support, then split into references-and-groups and boundary-edge test files. | FL054, FL061 |
| `split-memory-run` | 2 | Mx2 | `plugins/cobuilder-memory/hooks/run.ts:35` | Split memoryRun into one helper for each phase, with a small state object between them. | HC020, OF021 |
| `export-artifact-inputs-object` | 2 | Mx2 | `plugins/artifact/scripts/export_artifact.py:417` | Pass the PR data as one dataclass instead of twelve parameters. | TP001, TP002 |
| `repair-status-plan-context` | 2 | Sx2 | `shared/tracker_port/repair_status.py:53` | Group records, merged, pr_tracked, and out in one small dataclass. | TP004, TP005 |
| `split-validate-record` | 2 | Sx2 | `shared/validate_decision_state.py:251` | Move required fields, history, delivers, and maps_to checks into helpers. | HC012, UV002 |
| `split-build-builds-view` | 1 | Sx1 | `plugins/artifact/scripts/build_builds_view.py` | Move the plan readers (read_epics, read_rubrics, read_plan, port_slice_rows) into a plan_reader module and keep render and main here. | FL009 |
| `split-export-artifact` | 1 | Lx1 | `plugins/artifact/scripts/export_artifact.py` | Split it into modules for the marker seam, the bundle loaders, the html build, and the publish manifest, with main left as the driver. | FL010 |
| `split-verify-gate` | 1 | Sx1 | `plugins/implement/scripts/verify_gate.py` | Move flatten, print_rows, print_table, and print_remediation into a gate_report module and keep the checks here. (low confidence) | FL016 |
| `split-generate-prompts` | 1 | Sx1 | `plugins/pr/scripts/generate_prompts.py` | Move call_gemini and run_generate into an image_render module and keep prompt building and main here. (low confidence) | FL021 |
| `split-build-index` | 1 | Lx1 | `shared/build_index.py` | Split it by record kind into collector modules (adrs, designs, contexts, plan docs), a joins module, and a thin build_index driver. | FL023 |
| `split-migrate-bundle` | 1 | Mx1 | `shared/migrate_bundle.py` | Move the data and layout migration steps into a migrations module and keep the runner and report in migrate_bundle. | FL026 |
| `split-validate-decision-state` | 1 | Mx1 | `shared/validate_decision_state.py` | Move the git helpers and the range walker into a decision_git module and keep the record validation here. | FL031 |
| `split-build-index-tests` | 1 | Mx1 | `tests/test_build_index.py` | Split it by claim into entity, join, and validation test files, and share the repo and bundle fixtures through conftest. | FL036 |
| `extract-vocabulary-parser-helper` | 1 | Sx1 | `tests/test_ddd_vocabulary.py` | Move the parser and its helpers to a helper module in tests/ and import it from both test files. | FL038 |
| `split-habit-coach-tests` | 1 | Mx1 | `tests/test_habit_coach.py` | Split it by section into hook, check-probe, and structure-join test files, and move FakeRunner into a shared fixture. | FL042 |
| `split-habit-smells-verify-tests` | 1 | Sx1 | `tests/test_habit_smells.py` | Move the verify_bundle habit.smells cases and their bundle helpers to tests/test_verify_bundle_habit_smells.py. | FL043 |
| `split-server-watch-tests` | 1 | Sx1 | `tests/test_server_watch.py` | Split the file into one test file for the feedback server and one for the watch command and its end-to-end loop. | FL050 |
| `split-slice-agent-tests-by-subject` | 1 | Sx1 | `tests/test_slice_agents.py` | Split into agent-frontmatter, slice-loop-contract, and vocabulary-agent test files that share the agent path constants. | FL051 |
| `move-version-bump-tests-to-packaging` | 1 | Sx1 | `tests/test_structure_install.py` | Move the two version-bump tests to a packaging test file, and keep the install cases here. (low confidence) | FL059 |
| `split-tracker-program-create-tests` | 1 | Sx1 | `tests/test_tracker_program_create.py` | Split into a duplicate-cb-id test file and a program-create test file, each with its own runner double. | FL066 |
| `split-export-artifact-main` | 1 | Mx1 | `plugins/artifact/scripts/export_artifact.py:629` | Split main into parse_args, load_inputs, and an export_one_pr function that holds the tier loop, the write, and the manifest update. | OF002 |
| `split-options-report-checks` | 1 | Sx1 | `plugins/architect/scripts/check_options_report.py:159` | Move each numbered check group into a small helper that takes the scan and returns Results. | HC003 |
| `split-rewrite-manifest` | 1 | Sx1 | `shared/_manifest.py:19` | Move the excluded_prs read, the hero list, the diff list, and the diagram list into helpers. | HC010 |
| `dedupe-unavailable-record-habit-smells` | 1 | Sx1 | `shared/habit_smells.py:82` | Add one helper that fills the unavailable record from a reason, and call it at each exit. | HC011 |
| `dedupe-habit-smells-collect` | 1 | Sx1 | `shared/habit_smells.py:82` | Extract an unavailable(record, reason) helper and a run_tool step, and call group_findings for the counts. | OF005 |
| `split-vocab-entry-parser` | 1 | Sx1 | `tests/test_ddd_vocabulary.py:47` | Move the entry-start, anchor, and definition checks into small validate functions that the heading walk calls. | OF006 |

### 6. Types

| Group | Findings | Effort | First location | Fix | Ids |
|---|---:|---|---|---|---|
| `type-memory-test-stubs` | 89 | Mx5 Sx84 | `plugins/cobuilder-memory/tests/check.test.ts:6` | Type the unused parameter as unknown. (low confidence) | AN020, AN021, AN024, AN025, AN026, AN027 and 83 more |
| `type-the-mcp-call-stubs` | 22 | Sx22 | `plugins/cobuilder-memory/tests/bank.test.ts:9` | Export an McpCall type from fakes.ts and use it for the calls array. | AN007, AN008, AN009, AN011, AN012, AN013 and 16 more |
| `type-the-hindsight-client` | 6 | Mx2 Sx4 | `plugins/cobuilder-memory/hooks/hindsight.ts:34` | Return Outcome<unknown> or a HindsightReply type, and narrow in each caller. (low confidence) | AN001, AN002, AN003, AN004, AN005, AN006 |

### 7. Comments

| Group | Findings | Effort | First location | Fix | Ids |
|---|---:|---|---|---|---|
| `trim-restating-comments-memory-tests` | 41 | Sx41 | `plugins/cobuilder-memory/tests/bank.test.ts:49` | Delete the comment. (low confidence) | CM069, CM070, CM072, CM076, CM078, CM080 and 35 more |
| `trim-restating-comments-memory-hooks` | 28 | Sx28 | `plugins/cobuilder-memory/hooks/bank.ts:6` | Delete the comment above the two constants. (low confidence) | CM014, CM019, CM026, CM030, CM031, CM037 and 22 more |
| `trim-restating-comments-viewer-shell` | 4 | Sx4 | `plugins/artifact/viewer/src/shell/Pager.test.tsx:89` | Delete the comment. | CM235, CM242, CM251, CM273 |
| `remove-misplaced-sheet-layer-comment` | 1 | Sx1 | `plugins/artifact/viewer/src/shell/sheet/header.tsx:47` | Delete the comment, or move it to components/ui/sheet.tsx where the layer token is set. | CM363 |
| `reword-misleading-viewer-comments` | 1 | Sx1 | `plugins/artifact/viewer/src/shell/rail/RailGroupView.tsx:110` | Reword it to say the press is ignored on the group that holds the current row, or drop it, since the next comment states the rule. (low confidence) | CM343 |

## Caveats

- **Second pass.** The first pass judged the `explicit-any` findings by file name and judged 31 test files by a default reason. The second pass read each line. Its judgments are more specific, with 139 different reasons for 157 findings. The first pass was wrong for most of them, so treat the other first-pass verdicts as less certain.
- **Low confidence.** 29 judgments carry `low`. The groups with such a finding show a note in the table.
- **Spot check.** I read the code for 10 sampled verdicts. Seven matched the code (a stale test header, an unused `json` import, a blind `except`, the stack-card copies, the parser bug, a typed stub cast, and a handler event cast). I confirmed only the line count of `test_slice_agents.py` (514), I part-checked the dead `App.tsx` claim, and I did not check the `any` at `hindsight.ts:34`. The sample is small and does not prove the other verdicts.
- **Missing type.** Group `type-the-mcp-call-stubs` names a type `McpCall`. No such type exists. `plugins/cobuilder-memory/types/index.d.ts` has 30 lines and no MCP type, so the fix must define it first.
- **Verified bug.** `parse_inventory_contexts` (`plugins/pr/scripts/extract_story.py:381`) never reaches its list-item branch, because the first `- ` branch always runs. The committed `inventory.yaml` uses the inline `paths: [x]` form, so it probably does not trigger today. Group: `fix-inventory-parser`.
- **Other drift.** `.claude/skills/ste-writing/ste-lint.py` lacks the `--fail-above` option of `shared/skills/ste-writing/ste-lint.py`. The finding CM004 and CM005 flag the same comment twice.

## Files

- `review-findings-2026-11-30.json`: every finding with its raw fields and its judgment.
- `structure-findings.json`: the structure record of step 12.
- `report-proposal-2026-11-30.md`: the Opus proposal for a report with per-type examples and feedback.
