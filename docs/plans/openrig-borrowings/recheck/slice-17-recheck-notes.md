# Slice 17, attempt 3 recheck notes (not a validation result)

HEAD `4f4cd5d2` of `wip/openrig-s17`. No attempt 3 file: the live record of C8 is missing (no OpenRouter credit).

## Score
- Without a live record: C1-C7 = 1.0, C8 = 0.0, so 7/8 = 0.875 (FAIL, threshold 0.90).
- With a good live record: 1.0 (PASS).
- A strict reading of the finding below (C4 = 0.5): 0.8125 without the record, 0.9375 with it.

## Findings
- The alias defect of attempt 2 is fixed (C2, C4): a save changes only the named fields, the change line is right, and an anchored field can be cleared. The alias attacks, the orchestrator case included, held on the save route, and the anchor change, anchor clear, and merge CRLF cases on the real page.
- Open, not scored: a `%YAML 1.1` file with a merge list (`<<: [ {...} ] # note`, or a block list with a comment above the items) loses the comment on the list at a save. Fix in `host_config/yaml_edits.ts` `expandMerges`: when `merge.value` is a seq, add `merge.value.commentBefore` and `merge.value.comment` to `comments`. Tried in a scratch copy: all merge cases then keep their comments.
- A correction to attempt 2, guidance 5: the host resolves a symlink at start (`config_path.ts`), so the plain-file case only applied to a link made after start. The fix writes through it now.

## Checks done
- Random saves: about 210,000 with aliases and merge keys, no wrong value and no refusal. The only comment loss was the merge list case (about 170,000 saves without merge lists lost none). Explicit alias comment cases lost none.
- `host_config` and `engineer_channels`: 443 passed, 1 skipped.
- False pass: the new tests on the code before the fix gave 15 failures. 7 deliberate breaks each failed a test.
- Real browser on the preview host: no console error.

## Checks open
- Structure script and Structure block for HEAD `4f4cd5d2` (new file `replace_file.ts`; `boundary.yaml` holds it).
- Test folders other than `host_config` and `engineer_channels` after the fix commit (they passed at `44421df4`).
- `tests/tools/test_studio_deploy.py` not rerun (the fix commit does not touch the deploy script).
- The whole suite.
- C8, the live record.
