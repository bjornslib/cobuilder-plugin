# Proposal: a findings section that a person can judge

Source: an Opus sub agent, 2026-11-30. The sub agent edited no repo file. This file is its proposal, saved by the main session. It is a proposal and not a decision. Design mode decides it (ADR-0035).

## FYI

- `shared/habit_smells.py` runs `habit-sensors --branch <base>`. On the default branch, with the base at HEAD, it reports zero findings. The 996 findings came from `habit-sensors --all`. Step 11 needs a full-tree mode before this proposal has data.
- The ids in `review-findings-2026-11-30.json` (`HC001`, `AN056`) are positions, so they change on each run. Structure findings have a stable `key`. Habit findings do not.
- `habit_smells.py` has 214 lines, which is over the 200-line limit. New code must go in a new file.
- Step 11 gives each smell group a P class, and the survivors enter the scored flow. Step 12 keeps structure outside the score. Today the two sections follow different rules.
- A feedback channel exists already: `serve_bundle.py` POST `/feedback` writes to `shared/ledger.py`. It is part of the bundle, not part of the review reports.

## Options

| Option | How it works | Trade-off |
|---|---|---|
| A. Static HTML only | Native `<details>` blocks and radio inputs. The agent also writes a seed feedback JSON file, and the person edits it by hand. | The file stays self-contained, with no script. The radio inputs save nothing, so the person must type each key by hand. That is slow for 1,000 findings. |
| B. Static HTML plus one small inline script | Option A, plus an inline script of about 80 lines. The script reads the controls and builds the feedback JSON. It offers Copy and Download. | The report stays one self-contained file. The founder template already uses inline JS for Copy. Without JS, the page falls back to option A. |
| C. A viewer page in `plugins/artifact` | Load the records into the bundle. The page sends feedback to the ledger through `serve_bundle.py`. | The loop is live, but the report is no longer one file. The page crosses the plugin seam (Principle 4). The artifact skill says review reports do not go through it. The page also needs a viewer build and Vitest work. |

## Recommendation

Use option B. It keeps the report one file and needs no server, and the page still works without JS. Option C costs a viewer slice and an ADR about the plugin seam, and it gives little more.

## Interaction design

The full controls go in the technical report only. The founder report shows one row for each type, with the count, the judgment mix, and the backlog groups. Each row links to its technical anchor, such as `#TYPE-explicit-any`.

Each finding type gets one `<section data-type="...">` block:

1. **Header.** The type name, the family (habit or structure), the count, and a judgment-mix bar, for example `debt 40 · accepted 12 · false 100 · unverifiable 5`.
2. **Type choice.** Three radio inputs: `resolve`, `skip`, and `decide per finding`. The default is `decide per finding`. A short note field follows.
3. **Three examples.** The script picks them, so each run gives the same choice. It takes `debt` findings first, at high confidence. It then orders them by size: lines over the limit, complexity, or `changes`. It takes no two examples from one file. If a type has fewer than three `debt` findings, the script fills the rest from the other judgments, worst first. A spread across files shows the type better than three findings from one file.
4. **Expand control.** A closed `<details>` with the summary "Show all 157". It holds every finding of the type, sorted by judgment and then by path. The block is closed by default, so the page does not show the whole list.
5. **Each finding row.** The row shows `path:line`, the tool message, and the validator judgment with its reason and evidence. A `debt` row also shows the fix, the effort, and the group. Three radio inputs follow: `keep`, `accepted`, and `false`. One note field follows them.

Below the type blocks, a **Backlog groups** table lists each `group` slug with its finding count, its effort mix, and a `resolve` or `skip` choice.

**Phone width.** The rows become stacked cards. The radio inputs wrap as one segmented line. The `path:line` text uses `overflow-wrap: anywhere`, so the page has no horizontal scroll.

**No JS.** The `<details>` blocks still open. The Copy and Download buttons stay hidden. A `<noscript>` note names the seed file `review-feedback-<date>.json`, which the person can edit. Each row shows its key in `<code>` for that edit.

## Feedback loop

1. The agent writes the reports, gives the engineer the technical report path, and waits.
2. The engineer marks the page and selects Copy. The engineer pastes the JSON into the chat, or saves the downloaded file.
3. The agent writes the file to `docs/architecture/review/review-feedback-<date>.json`.
4. "Propose a backlog design" reads the file before it groups the findings.

```json
{"schema": 1, "record": "review-findings.json", "record_commit": "<sha>",
 "types":    {"explicit-any": {"decision": "skip", "note": "test stubs"}},
 "groups":   {"type-the-hindsight-client": {"decision": "resolve"}},
 "findings": {"<key>": {"verdict": "false", "note": "a why-comment"}}}
```

The agent applies one order of precedence. A finding override wins over a type decision, and a type decision wins over the validator judgment. A `skip` removes the findings of that type or group from the backlog. The agent adds no judgment of its own.

**No feedback file.** The step stays as it is today. The agent shows the groups with `AskUserQuestion`, and the engineer confirms them or declines.

## Data contract

A new joined record, `docs/architecture/review/review-findings.json`, sits beside `habit-smells.json` and `structure-findings.json`. It does not replace them.

```json
{"schema": 1, "commit": "<sha>",
 "sources": {"habit": "habit-smells.json", "structure": "structure-findings.json"},
 "findings": [{
   "key": "explicit-any|plugins/cobuilder-memory/tests/hindsight.test.ts|<anchor>",
   "type": "explicit-any", "family": "habit",
   "raw": {"file": "...", "line": 44, "message": "...", "source": "eslint:..."},
   "judgment": {"value": "false", "confidence": "high", "reason": "...",
                "evidence": "path:line", "fix": null, "effort": null,
                "group": null, "by": "validator"},
   "override": null}],
 "groups": [{"slug": "...", "keys": ["..."]}]}
```

- A structure finding keeps its `key` from `structure-findings.json`.
- A habit finding needs a new stable key made from the smell, the path, and an anchor. The anchor is the symbol name when the message names one, and the line otherwise. The key of a duplicated-code finding joins its sorted locations.
- A finding with no validator result holds `"value": "unjudged"`.
- `override` holds the human verdict after the agent applies the feedback.
- The epics in `goal.json` keep their `findings` list of keys, as `structure-review.md` sets now. Habit keys go into the same list.

## Where the change lands

- `SKILL.md` step 11 scans the full tree. A new step 12a joins the records, and the validator sub agents judge the findings. A new step 12b renders the section. The rule "a group over 100 shows one count plus the top 10 files" becomes "three examples plus a closed full list".
- In `references/structure-review.md`, "Propose a backlog design" reads the feedback file first and covers habit findings.
- A new reference, `references/findings-review.md`, holds the validator brief and the example-pick rule.
- A new script, `shared/review_findings.py`, has three subcommands: `join`, `render` (the HTML fragment and the inline script), and `apply-feedback`. The script moves data, and the validators write the judgment.
- The technical template gets one example type block. The founder template gets the type table.
- A new ADR, ADR-0051, amends ADR-0038 on the group rule. It depends on ADR-0046 and ADR-0049.
- These rules must stay true:
  - The review score never reads a judgment, an override, or the feedback.
  - The full list of a type stays closed by default.
  - Each `reason`, `fix`, and `note` is one sentence of 25 words or fewer, under a new prose budget cap.

## Checks

- **`join` test.** Each raw finding appears once, and each key is unique. Each `judgment.value` is one of the allowed values.
- **`render` test.** The test parses the HTML with `html.parser`.
  - It finds one section for each type.
  - Each section has three rows or fewer outside `<details>`.
  - The closed `<details>` of a type holds as many rows as its count.
  - Each `data-key` exists in the record.
- **`apply-feedback` test.** A skipped type leaves the backlog, and a finding override wins. An unknown key is reported, not dropped. A different `record_commit` gives a warning.
- **Score test.** The input to `compute_scores.py` is the same with and without a feedback file.
- **Script check.** A Node smoke test sets three controls in the inline script. Copy must then give JSON that `apply-feedback` accepts.
- **Blind pass.** A fresh agent gets a report and a feedback file and writes a backlog `goal.json`. Each key in it must be an effective `debt` key. Keep the transcript.

## Risks and open questions

1. **Line anchors move after edits.** Recommendation: use the symbol when the message names one, and the line otherwise. Report keys that do not match as `fixed` or `new`, as the structure trend does.
2. **Page size.** The page gets about 1,000 rows at about 400 bytes each, so about 400 KB. Recommendation: accept the size, and keep the full list in the technical report only.
3. **Validator cost.** Each run needs about 30 shards. Recommendation: keep a judgment when the key and the file hash stay the same.
4. **Overrides on the next run.** Recommendation: carry them over. Maintenance mode reads the latest feedback file, so a human `false` stays `false` for that key.
5. **The P class of a smell group and the score.** Recommendation: keep the group P class as today. A human verdict changes the backlog, not the score.
6. **A `--all` mode for `habit_smells.py`.** Recommendation: add the mode in a new module, because the file is over the limit.
