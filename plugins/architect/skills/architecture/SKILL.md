---
name: architecture
description: This skill should be used when the user asks to "review architecture", "audit codebase health", "design a system", "maintain codebase health", "check system design", "perform architecture review", "assess code quality", "security audit", "record an architecture decision", "create an ADR", "document a bounded context", "write a boundary record", "generate decision viewpoints", "document the architecture", "debug this", "find the root cause", "why is this failing", "diagnose", "explore options", "compare alternatives", "are these the right technology choices", "is this flow designed correctly", or mentions review, design, maintenance, architecture audit, codebase health, technical debt, refactoring plan, system design, decision records, architecture description, bounded context, or architecture governance. Supports seven modes -- design, review, maintenance, decisions, describe, debug, and options -- invoked via skill argument or interactive prompt.
version: 1.0.0
title: "Architecture Review, Design & Maintenance"
status: active
---

# Architecture Review, Design & Maintenance

A mode-switchable skill for seven use cases. System design covers architecture decisions and ADRs. Codebase review runs a security, architecture, and quality audit and produces dual HTML reports. Maintenance covers trend analysis and an incremental backlog.

Decision records follow 42010 governance rules, with a state machine and a value facet. Architecture description documents a bounded context to the project standard. Debug diagnoses a root cause through divergent hypothesis generation. Options asks whether the flow and the technology choices are still right, and writes one HTML report of inquiries, diagrams, and alternatives.

Design, review, and maintenance modes load a curated subset of the bundled corpus through `references/corpus-index.md`, plus the detected stack card from `references/stacks/`. Decisions and describe modes follow `references/decision-records.md` and `references/architecture-documentation.md`. Design, review, and debug modes also use `references/divergent-exploration.md`.

## Mode Invocation

Accept a mode argument if the user supplies one at invocation. Prompt for one if the user gives none.

**Argument-based invocation:**
- `/architect:design` -- Design mode
- `/architect:review` -- Architect review mode
- `/architect:maintenance` -- Maintenance mode

- `/architect:decisions` -- Decision Records mode. Internal: `pr:generate` and `pr:review` call it. It has no command file.
- `/architect:describe` -- Architecture Description mode. Called by design mode and by `pr:baseline` for self-analysis only. It has no command file.
- `/architect:debug` -- Debug mode
- `/architect:options` -- Options mode

These modes are self-only. They analyse only the repo of the current session. Odyssey can target another checkout. Architecture cannot. If the user asks to analyse a different local checkout, or to override where output lands, refuse.

**Interactive fallback:** If invoked without an argument, prompt: "Which mode? (design / review / maintenance / decisions / describe / debug / options)". Do not assume architect review mode by default.

**Content-inferred fallback:** If the user says "help me design this" without a mode argument, infer `design`. If the user says "audit my codebase", infer `review`. If the user says "record this decision", "create an ADR", or "extract decisions from this PR", infer `decisions`. If the user says "document this module or context" or "write the boundary record", infer `describe`. If the user asks "why is X failing", asks to "find the root cause", or says "debug this", infer `debug`. If the user asks "is this flow right", "are these the right technology choices", or "what are the alternatives", infer `options`.

Narrated per-PR story generation, meaning explain-diff narratives, scene art, and voice narration, is not part of this skill. It lives in the `odyssey` skill in this plugin.

## Repo

The repo is always the git toplevel of the current session. Normalise it once with `git rev-parse --show-toplevel`. There is no foreign target.

**Working directory.** Run READ commands at the repo toplevel. This keeps the bare `grep` and `find` commands in `references/saas-checklist.md` working. It also lets stack cards test bare filenames like `[ -f pyproject.toml ]`. Send WRITES to `{doc_root}` or `{doc_root}/review/`.

## Documentation Root

`{doc_root}` is always `docs/architecture/` under the repo toplevel.

If the repo already has a populated `docs/adr/` or `doc/adr/` tree, adopt that tree instead of creating a second one.

Send HTML review and maintenance reports to `docs/architecture/review/`. Filenames stay `architecture-review-YYYY-MM-DD-{technical,founder}.html`. Keep the pair co-located, because they cross-link with relative hrefs.

Resulting layout:
```
{doc_root}/adr/ADR-NNNN-<slug>.md
{doc_root}/contexts/<context-id>/{canvas.md,boundary.yaml}
{doc_root}/INVENTORY.md
{doc_root}/decisions/           # generated viewpoints
{doc_root}/review/              # HTML reports, both files together
{doc_root}/options/<name>/      # options report, one HTML file
```

## Workflow state

Design mode writes gate values, the program stage, and the epic branch only through the tracker script. [shared/tracker-usage.md](../../../../shared/tracker-usage.md) lists every operation and its arguments. Design mode names the calls in `references/design-mode.md`.

## Mode Workflows

### Design Mode

This mode designs a change before any code exists. It interviews the
engineer, explores options, challenges the approach, and drafts an ADR.
Load `references/design-mode.md` on demand. That file is the source of
truth for what each stage produces. This section is the run order.

This mode is self-only. It needs `uv` and a git repo, never
`GEMINI_API_KEY`. It generates no art and no audio. It writes
`docs/architecture/designs/<name>/` and one proposed ADR. It never enters
`data/story.json`. A design has no PR number. Odyssey's Generate mode later
files it under the number that `gh pr create` returns. Do not implement
that join here.

`--non-interactive` runs stages 0 through 6 and stops before stage 7.

1. **Self-only.** Refuse `--repo` and `--store`. If the user asks to
   design against a foreign checkout, refuse. Normalize the repo with
   `git rev-parse --show-toplevel`. There is no foreign target.

2. **Resolve `<bundle-dir>`** per Hub resolution in
   the odyssey skill's `SKILL.md`, including the consumer `.prodyssey` to
   `.cobuilder-architect` pre-step, then **migrate the bundle**:
   ```bash
   uv run "${CLAUDE_PLUGIN_ROOT}/shared/migrate_bundle.py" --bundle-dir <bundle-dir>
   ```

3. **Stage 0 — Name and outcome.** The engineer states the outcome and
   names the design **before** you read a file. The outcome names a
   state, not an activity. Write it into `goal.outcome` and
   `goal.done_when`.

   Then search existing designs for a semantic duplicate. Follow
   `references/design-mode.md` §3. For each candidate under
   `docs/architecture/designs/*/`, read `goal.outcome`, `intent.problem`,
   and the ADR draft. Judge whether the candidate addresses the same
   problem. **Report what you searched and how many designs exist.**
   Never give a bare "none found". If the tree is empty, say so, and say
   this is the first design. If you searched N designs and none match,
   say so. On a hit, show the match and its stage, read with
   `tracker.py list-programs`. Let the engineer choose with
   `AskUserQuestion`: resume it, supersede it, or proceed because it is
   genuinely different. For a superseded design, run
   `tracker.py set-program-stage <old name> superseded`, and add a pointer
   to the new name.

4. **Stage 1 — Ground.** **Auto-baseline check.** If
   `<bundle-dir>/data/story.json` or `<bundle-dir>/inventory.yaml` is
   missing, announce "No baseline found, running baseline first" and run
   `/architect:baseline` before continuing. If a baseline
   exists, do not re-run it. Say that baseline will run, then report the
   elapsed time. Do not run it in silence.

   Only read now. Load the districts in `inventory.yaml` that the
   outcome touches. Load the ADRs that cover those districts. Load the
   matching stack card, and earlier timeline entries in the same
   districts. See the odyssey skill's `references/interview-guide.md` §2.

   Ground the design in the same corpus a review would use:
   1. Read `references/corpus-index.md` Section 1 for symptom mappings.
   2. Load up to 3 files from `references/corpus/principles/architecture/*`,
      `references/corpus/principles/ddd/*`, and
      `references/corpus/principles/design_patterns/*`.
   3. Detect the stack through `references/stacks/` (card fields,
      detection precedence, and fallback rules live in
      `references/stacks/README.md`), then load the Corpus Load list of
      the matched card. Use its Reference Structure as the starting
      skeleton for component boundaries.
   4. Load `references/corpus/principles/resilience/*` if the system has
      external integrations. This step is optional.
   5. If the corpus above leaves the topic under-covered, escalate to
      `references/book-index.md`'s Tier 2: load a minimum of 3 nano-tier
      excerpts for the candidate books, then escalate any one of them to
      mini or full only when its principles are judged to matter for this
      design (ADR-0021). Full-tier loading is never automatic.

   Vocabulary fallback: when `DDD-VOCABULARY.md` is absent, stage 1
   runs the vocabulary bootstrap (`references/vocabulary-bootstrap.md`)
   before drafting, declared to the engineer like the baseline run
   above. `references/design-mode.md` holds the full procedure.

   Draft a private hypothesis and a gap list from this grounding. Keep
   both hidden until stage 2 asks the problem and the approach. The
   divergent-exploration pre-flight gate runs later, at stage 3.

5. **Stage 2 — Interview.** Follow `references/design-mode.md` §5 and
   the odyssey skill's `references/interview-guide.md`. Cover five topics
   only: problem, approach, boundaries, assumptions and unknowns, and
   stop condition. **Do not ask which options they rejected.** A
   rejected option is an outcome of stages 3 and 4, not an input. Never
   ask a question the evidence already answers. Rank the gaps. Drop a
   topic the ground step already closed. Ask the problem first, then the
   approach, before you show the hypothesis from stage 1. Ask authorship
   as a closed question. Play the interview draft back before you move
   on. `alternatives` stays empty. That is correct.

6. **Stage 3 — Explore.** Invoke divergent exploration with the design
   frame set. This is the pre-flight gate in
   `references/divergent-exploration.md` §1, run using the design frame
   set (§3). Use the same dual-path guard as mermaid authoring
   (odyssey PR review mode step 4):

   1. Run divergent exploration per `references/divergent-exploration.md`
      with the design frame set. Return survivors and risks. Do not
      write the ADR here.

   2. This step can legitimately no-op if an abort condition applies.

   State the pre-flight gate result before you proceed either way. The
   approach the engineer stated is one candidate, not the given one.
   Seed the frames with the interview answers. Survivors and the risk
   list feed stage 4.

7. **Stage 4 — Challenge gate.** Follow `references/design-mode.md` §7 in
   full. This stage is the product. It is the only producer of
   `intent.alternatives`. A skipped or toothless challenge is a defect.

   Confront unconsidered risks. Contest the approach where a survivor
   beats it on a stated criterion. **No citation, no challenge.** A
   challenge must cite an ADR id, a district id from `inventory.yaml`, or
   a stack-card boundary rule. Never cite a `path:line` location, because
   no line exists yet.

   State an empty result in plain words. Write the sentence the engineer
   should read: exploration surfaced no risk outside what they already
   named, and no survivor beat the stated approach. That sentence proves
   the stage ran. **Do not continue to stage 5 if `alternatives` is
   still empty and the challenge was silent.**
   `goal.min_work.challenge_stage_run` must be true before the design
   can complete.

   Survivors populate the Considered Options section of the ADR. Every
   trap the challenge flags becomes a rejected-option entry with its
   reason recorded. This is what turns the ADR from a record of one
   choice into a record of a decision.

8. **Stage 5 — Draft.** Write the assessment first (`stage: "design"`,
   every finding `kind: "prediction"`). Follow
   `references/design-mode.md` §8 and §9. Show `intent` and `assessment` to the
   engineer before you write them to disk. Every prose field obeys
   `${CLAUDE_PLUGIN_ROOT}/shared/prose-budget.md`. Run `prose_budget.py check` on each JSON file.

   Write the five artifacts as `references/design-mode.md` §9 says. Then:

   6. **Start the viewer.** Run `uv run "${CLAUDE_PLUGIN_ROOT}/shared/build_index.py"`,
      then invoke `Skill("cobuilder-artifacts", args="view")`. View mode
      reuses a running server. Follow Present for review in
      `Skill("cobuilder-artifacts")` with the route `#/<work>/intent`, and
      give the engineer the link.

9. **Stage 6 — Review routing.** Follow `references/design-mode.md` §10.
   Material feedback returns to stage 3. Cosmetic feedback returns to stage 5.
   Each round, follow Present for review in `Skill("cobuilder-artifacts")`
   with the route `#/<work>/intent` before you ask about the draft. Detect
   churn: two rounds with no material change mean the loop circles, so name
   the disagreement and ask the engineer to decide.
   **State the classification. Let the engineer overrule it.**

10. **Stage 7 — Branch.** Follow `references/design-mode.md` §11. It is
    unreachable under `--non-interactive`, because nobody is there to
    confirm. Create the **first local branch only**, with no push and no
    `gh pr create`.

**Output:** A named directory,
`docs/architecture/designs/<name>/`, holding `goal.json`, `intent.json`,
`narrative.json`, `assessment.json`, `pr-draft.md`, and
`diagrams/level-{1,2,3}.mmd`. Plus one ADR at
`docs/architecture/adr/ADR-NNNN-<slug>.md`, with component boundaries,
interface contracts, and dependency direction. `references/design-mode.md`
is the source of truth for each artifact's exact shape.

### Options Mode

This mode asks whether the flow and the technology choices of a system are
still right, and what other options exist. Load `references/options-mode.md`
on demand. That file is the source of truth for the full procedure. This
section is the summary.

**Scope:** One system area, or the whole repo with `--non-interactive`. The
mode is self-only. It refuses `--repo`, `--store`, and any output override.
It needs `uv` and a git repo, never `GEMINI_API_KEY`. It proposes and never
decides. Design mode stage 4 alone fills `intent.alternatives`. It runs no
divergent exploration. It states the pre-flight gate result in one line.

**Workflow:** Seven stages, 0 to 6: Frame, Ground, Inquire, Options, Draw
and write, Verify, Hand off. Stage 6 prints the report path and the
inquiry IDs. It suggests `/architect:design` and does not start it.

**Corpus chain:**
1. Read `references/corpus-index.md` Section 1 for symptom mappings.
2. Detect the stack through `references/stacks/` and load the Corpus Load
   list of each matched card.
3. Load up to 3 files from `references/corpus/principles/architecture/*`,
   `references/corpus/principles/ddd/*`, and
   `references/corpus/principles/design_patterns/*`.
4. Load `references/corpus/principles/resilience/*` if the system calls
   external services.
5. Read the repo, its ADRs, and earlier reviews and plans.

**Output:** One file, `docs/architecture/options/<name>/options-report-YYYY-MM-DD.html`.
It holds three inline SVG figures and the inquiries `F1`, `T1`, `G1`. It
is the only output. Run `scripts/check_options_report.py` on it before the
hand-off.

### Architect Review Mode

**Scope:** An audit of security, architecture, code quality, scaling, maintainability, dependency health, and testing. Produces two linked self-contained HTML reports.

**Corpus chain:**
1. Read `references/corpus-index.md` Section 1 for symptom mappings.
2. Load design corpus (`references/corpus/principles/architecture/*`, `references/corpus/principles/ddd/*`, `references/corpus/principles/design_patterns/*`).
3. Detect the stack through `references/stacks/` (precedence and fallback rules live in `references/stacks/README.md`), then load the Corpus Load list of the matched card. Apply its Boundary Rules and Review Checks. Report deviations from its Reference Structure as architecture findings.

4. **Read security corpus (applicability read, ADR-0021 addendum):** For all 14 files under `references/corpus/principles/security/*`, this is mandatory for architect review mode and has two passes:
   1. Read the first ~30 lines of every file (this covers `id`/`name`/`category`/`canonical_tags`/`sources`/`summary` for all 14, with margin — never fewer than 30 lines, never fewer than all 14 files). Never skip a category's summary.
   2. For each file, read the remainder in full unless the summary clearly shows the category has no applicable surface area in the codebase under review. **When applicability is ambiguous, read the file in full** — this is the opposite default from book-index.md's Tier 2 escalation (§ below), because a missed security finding in this skill's compliance-weighted report is worse than a wasted read.
5. Load `references/corpus/principles/testing/*`, `references/corpus/principles/resilience/*`, and `references/corpus/principles/data_systems/*` (as design choices).
6. Load `references/corpus/refactorings/*` for diagnostic smells.
6a. If the corpus above leaves a finding's topic under-covered, escalate to `references/book-index.md`'s Tier 2 rule (ADR-0021): load a minimum of 3 nano-tier excerpts for the candidate books, then escalate any one of them to mini or full only when its principles are judged to matter for the finding. Full-tier loading is never automatic. This step is separate from, and does not replace, the mandatory 14-file security corpus load in step 4.

7. Load `references/corpus/reviews/*` for worked audit examples.
8. **Load the SaaS checklist:** `references/saas-checklist.md` -- the detection method for SaaS-specific security, architecture, and quality issues. Run its individual detection commands from the repo toplevel. Do not run its 5-phase pipeline (Section 10). That pipeline writes scratch files outside the repo.

9. Blind-spot hunt: run divergent exploration per `references/divergent-exploration.md` using the **review frame set** (§3), after the checklist above finishes. Tell hunters what the checklist already found, and instruct them to look elsewhere. This is what makes it a blind-spot hunt rather than a duplicate scan.

10. Vocabulary check (ubiquitous language), after step 9. This step writes no glossary file. It adds findings and a proposal to the Technical Report.
    - **Glossary absent** (`DDD-VOCABULARY.md` not at the repo root): report a `P1` finding. An absent glossary means no name to check against. The generic-technical-name row in `references/corpus-index.md` is the finding template.
    - **Glossary present:** load it. Report each code name that the glossary lists under `_Avoid_`. Report each generic name (`Manager`, `Processor`, `Handler`, `Data`, `Info`) where the glossary holds a domain term for that thing. Report each term the code uses with a meaning that differs from its glossary entry. Rate each finding with the severity rules below. Count these findings under Maintainability.
    - **Propose a vocabulary** in both cases, as a "Proposed vocabulary" section of the Technical Report. Work from your understanding of the codebase's components (real directories, classes, events, and routes) and of its business outcomes and context (README, `CLAUDE.md`, ADRs, and design docs). For each component, list the candidate terms with their DDD kind and the evidence for each. Then check whether each current name is sensible: does it say what the thing does for the business, and would a domain expert recognise it? Take terms from the code and the project's own documents, never from the corpus. When the glossary is present, propose only terms it lacks, or terms it holds in a form that the evidence contradicts.

11. Habit-hooks scan, after the vocabulary check (step 10) and before the
    reports. Run `uv run "${CLAUDE_PLUGIN_ROOT}/shared/habit_smells.py" --repo . --branch <base>`, where `<base>` is the default branch. The script writes `habit-smells.json` beside the reports in `docs/architecture/review/`. Name the tool habit-hooks and the branch base in a one-line report to the engineer. Read the record, then write a `## Mechanical smells` section into both HTML reports:
    - A group with more than 100 findings is one count plus the top 10 files. A group with 100 or fewer findings lists its files. Never list a large group in full.
    - Classification: a swallowed-exception group starts at P1 (cite `references/harness-security.md`). A group over 100 findings starts at P1. Every other group starts at P2. Change a group's class only with evidence, and state the evidence.
    - When the record says `run_complete: false`, add a P1 finding for the incomplete-run state. Name the tool habit-sensors and say the run is incomplete. Write the section on a complete run. When the run is incomplete, rest no pair on an incomplete result.
    - When the record says `available: false`, the section states the reason the scan is unavailable and claims no clean scan.
    - The count for a smell group is issue locations, which the record names in count_basis.
    - The `habit.smells` key in `shared/verify_bundle.py` reads the same record file.

    **Full-tree scan, after the habit-hooks scan.** Run `uv run "${CLAUDE_PLUGIN_ROOT}/shared/review_findings.py" scan --repo . --out docs/architecture/review/habit-scan-all.json` from the repo toplevel. The scan runs habit-sensors --all over the whole tree. It writes the full-tree habit record `habit-scan-all.json` beside `habit-smells.json`. Step 12 reads this record as the habit source of the join. The `## Mechanical smells` sections keep `habit-smells.json` as their source.

12. **Structure findings record, after the habit-hooks scan.** Run `uv run "${CLAUDE_PLUGIN_ROOT}/shared/structure_evidence.py" --repo --out docs/architecture/review/structure-findings.json` from the repo toplevel. The engineer commits the record with the reports. The record sits beside `habit-smells.json`. After the script ends, read the record and `references/structure-review.md`.
    - Write a `## Structure` section into both HTML reports.
    - The section lists the top findings by change count, each with a judgment: `debt`, `accepted`, or `false`.
    - The section also lists the folder table rows that the reference names.
    - When the script fails, the section says so and claims no clean result.
    - The section never changes the review score.
    - Join the findings. Run `uv run "${CLAUDE_PLUGIN_ROOT}/shared/review_findings.py" join --repo . --habit docs/architecture/review/habit-scan-all.json --structure docs/architecture/review/structure-findings.json --out docs/architecture/review/review-findings.json` from the repo toplevel. The join gives each finding a review key. Every judgment starts at `unjudged`.
    - Judge the findings. Split the findings into shards of about 50 findings each. Send each shard to one sub agent. Each sub agent reads the source code of every finding in its shard at the file and line that the record names. The sub agent gives each finding one judgment value: `debt`, `accepted`, or `false`. No script writes a judgment.
    - Write each reason by hand from the code you read at that file and line. Do not set a value or a reason with a loop or a template for a finding type. A reason names a fact of that finding's code. Two findings of one type do not share one reason text unless the sub agent read the same fact at each line. Tell each sub agent this rule in its task. The sub agent writes one judgment file per shard in `docs/architecture/review/`. Run the join again with `--judgments` and the judgment files. The second join sets the judgment value of each matched finding. Copy `key`, `type`, and `raw` from the finding in `review-findings.json` without a change. The join matches each entry by `key`. Add `judgment` with `value` and `reason`.

      ```json
      {
        "findings": [
          {
            "key": "unsafe-eval|shared/alpha.py|fa9b91187362",
            "type": "unsafe-eval",
            "raw": {"column": 1, "file": "shared/alpha.py", "line": 2, "message": "eval of input", "source": "ruff:S307"},
            "judgment": {"value": "debt", "reason": "eval runs the value of a variable as code at this line"}
          },
          {
            "key": "empty-block|shared/alpha.py|d74ff0ee8da3",
            "type": "empty-block",
            "raw": {"column": 1, "file": "shared/alpha.py", "line": 3, "message": "empty block", "source": "ruff:S307"},
            "judgment": {"value": "accepted", "reason": "the block holds only pass as a deliberate placeholder"}
          }
        ]
      }
      ```

    - Render the blocks. Write the technical report first. Then run `uv run "${CLAUDE_PLUGIN_ROOT}/shared/review_findings.py" render --record docs/architecture/review/review-findings.json --into <technical report>`. The render command writes one block for each finding type into the "Findings by type" section of the technical report, between the marker pair. The technical report template holds the marker pair. Keep it in the report that you write. That section sits after the `## Mechanical smells` and `## Structure` sections. Give the section the number that follows the sections before it. The founder report holds no blocks. It keeps the top 10 rule for a large group.
    - The engineer marks findings on the report page and pastes one marks file into the chat. Save the marks file as `docs/architecture/review/review-marks-<date>.json`. Do not open, print, or search the marks file before the gate runs, because the gate command needs only the file path: `uv run "${CLAUDE_PLUGIN_ROOT}/shared/review_findings.py" gate --record docs/architecture/review/review-findings.json --marks docs/architecture/review/review-marks-<date>.json`. The gate writes the effective mark of each finding into the record.
    - Then follow "Propose a backlog design" in `references/structure-review.md`. When the engineer does not decline, that section writes `docs/architecture/designs/<name>/goal.json`.

Survivors enter the normal P0/P1/P2 severity flow below. The scoring rubric, impact taxonomy, size categorisation, and both report templates need no changes.

**Output:** Two linked HTML artifacts, written to `docs/architecture/review/`:
1. **Technical Report (B)** -- First. Severity-tagged findings (P0/P1/P2), file-level evidence blocks, code paths, and remediation prompts. Uses `references/reports/architecture-review-TECHNICAL-TEMPLATE.html` as the design reference.

2. **Founder Report (A)** -- Second. It translates the Technical Report findings into plain language. It carries a health score (0-100), a letter grade, and 8 category breakdown bars.

Findings are business-impact-first, with right-aligned severity badges (`Blocking` / `Warning` / `Plan` / `Pass`). It also carries a phased remediation plan, AI prompt packs with copy buttons, and a comparison with the previous scan. Find the previous scan with the Prior scan detection rule under Historical Trending. If it finds none, state: "This is the first scan. Future audits will compare against this baseline." Uses `references/reports/architecture-review-FOUNDER-TEMPLATE.html` as the design reference.

**Always generate both reports.** No toggle to skip either.

**Vocabulary offer:** The offer to run the vocabulary bootstrap
(`references/vocabulary-bootstrap.md`) comes AFTER the reports are written,
at the run's end -- never mid-run. It waits for a yes. Before it asks, the
offer states its evidence source: the baseline districts in `inventory.yaml`
when the bundle has them, and verified code symbols otherwise.

### Maintenance Mode

**Scope:** Trend analysis and net-new finding detection. Reuses the review corpus chain.

**Prior scan detection:** Follow the Prior scan detection rule under Historical Trending.

If a prior scan exists:
- Compare the current findings with the prior scan.
- Surface NEW, ESCALATED, STABLE, and RESOLVED items in the Trend section.
- Highlight regressions in a top callout.

If no prior report exists, state: "This is the first scan. Future audits will compare against this baseline."

**Corpus chain:** Same as architect review mode.

**Habit-hooks trend, after the corpus re-audit and before the trend
report.** Run the same scan that architect review mode runs:
`uv run "${CLAUDE_PLUGIN_ROOT}/shared/habit_smells.py" --repo . --branch <base>`. The
script writes `habit-smells.json` beside the reports. Read the record, then
diff each (smell, file) pair against the previous report's
`## Mechanical smells` section. Tag each pair NEW, ESCALATED (the count rose), STABLE, or
RESOLVED (it is gone). Feed the pairs into the trend report beside the
corpus findings, in the same NEW/ESCALATED/STABLE/RESOLVED language the
corpus findings already use.
When the previous report holds no `## Mechanical smells` section, every pair is NEW. This scan sets the baseline for later trends.
When the record says `run_complete: false`, diff no pair and tag nothing. The trend waits for a complete run.
Carry the degraded rules of architect review mode: when the record says `run_complete: false`, that is a P1 finding naming the tool habit-sensors. When the record says `available: false`, the section states
the reason and claims no clean scan. Name the tool habit-hooks and the
branch base in the report.

**Structure trend, after the habit-hooks trend.** Use the committed record as the previous record:
    - Run `git show HEAD:docs/architecture/review/structure-findings.json > <temporary path>` from the repo toplevel.
    - When git reports that the path does not exist, the trend says so. Run the script with only `--repo` and `--out`, and label every finding `new`.
    - When `git show` succeeds, read the commit of the previous record. Run `uv run "${CLAUDE_PLUGIN_ROOT}/shared/structure_evidence.py" --repo --out docs/architecture/review/structure-findings.json --since <commit> --compare <temporary path>` from the repo toplevel. When that commit is `null`, leave out `--since`.
    - Report the trend of each finding, and the fixed list, from the new record. Follow `references/structure-review.md` for the trend rules. The script compares the keys. The agent compares nothing by hand.
    - When the script fails, or its output says that it cannot read the previous record, say so. Do not claim a clean trend.

**Vocabulary check:** When `DDD-VOCABULARY.md` exists at the repo root,
load it where the mode names districts or terms. When it is absent,
state the absence in the run's output. This mode writes no glossary.

**Refactoring invocation:** When diagnostics flag a specific smell (god class, duplicated code, long function, and so on), load the matching `references/corpus/refactorings/<smell>.yaml` on demand. Do not pre-load all refactoring files.

**Output:** A trend report (HTML or markdown), written to `docs/architecture/review/`, showing the delta, plus an incremental backlog. If the findings call for structural fixes, produce a refactoring plan that references the loaded refactoring YAML.

### Decisions Mode

**Scope:** Author, retro-extract, or update ISO/IEC/IEEE 42010 decision records. These are ADRs with a machine-readable frontmatter index, a state machine, and a mandatory value facet. This mode also refreshes the generated decision viewpoints.

**Workflow:**
1. Read `references/decision-records.md` for the full record schema, the state machine, the transition rules, and the integrity rules. Read it before writing any record.
2. Start every new record from `references/templates/adr-template.md`. Records live in `{doc_root}/adr/ADR-NNNN-<slug>.md` (zero-padded, next free number).

3. For retro-extraction from a merged PR, write one record per structural decision in the PR. Set `state: approved` (it merged), set `source_pr`, and date `history` entries to the merge. Never invent dates (see the integrity rules).

4. During retro-extraction, also consult the ADR Topics of the detected stack card (`references/stacks/`) as a checklist for decisions the codebase made but never recorded.
5. Every record MUST carry a `delivers` block (capability, benefit, and beneficiary) and a `## Value delivered` body section. A record without value framing fails the standard.
6. Anchor `maps_to` to a context or module that exists in a `boundary.yaml` under `{doc_root}/contexts/`. If nothing documents the context, flag it, or switch to `describe` mode first.
7. After you add or change records, refresh the three viewpoint files in `{doc_root}/decisions/` (relationship, chronology, capabilities), so they stay consistent with the record set.
8. Rebuild the self-bundle projection and start the viewer, so the ADR
   just written actually shows up:
   ```bash
   uv run "${CLAUDE_PLUGIN_ROOT}/shared/build_index.py"
   ```
   Then `Skill("cobuilder-artifacts", args="view")`. Reuses an
   already-running server for this hub; never starts a second one.

   Before you ask the engineer about the record, follow Present for review
   in `Skill("cobuilder-artifacts")`. Use the page of the record, or
   `#/<work>/intent`. Give the engineer the link.

**Vocabulary check:** When `DDD-VOCABULARY.md` exists at the repo root,
load it where the mode names districts or terms. When it is absent,
state the absence in the run's output. This mode writes no glossary.

**Output:** ADR file(s) plus updated viewpoint indexes, under `{doc_root}`. Canonical standard: `references/standard.md` §5.4.

### Describe Mode (Architecture Description)

**Called by design mode.** Design mode (self-only) calls describe from stage 1 for stale, missing, or uncovered contexts. `pr:baseline` also calls describe, for self-analysis only. Describe has no command file.

**Scope:** Document a bounded context to the Architecture Documentation Standard of the project: a ddd-crew canvas, C4 diagrams, and the machine-diffable boundary record that makes drift detectable.

**Workflow:**
1. Read `references/architecture-documentation.md` for the authoring procedure, and consult `references/standard.md` (canonical) for artifact definitions.
2. **Verify before writing.** Ground every claim in code. Enumerate the modules of the context, grep its real import edges in both directions, and identify its actual public interface. Never write a boundary rule you have not checked against the code.

3. Produce the context bundle in `{doc_root}/contexts/<context-id>/` from the templates: `canvas.md` (from `references/templates/canvas-template.md`, eight canvas sections plus embedded C2/C3 Mermaid) and `boundary.yaml` (from `references/templates/boundary-template.yaml`). Seed `forbidden_dependencies` candidates from the Boundary Rules of the detected stack card (`references/stacks/`), and keep only those verified against the code in step 2.

4. Record any boundary violation found during verification, such as inverted imports, schema leakage, or term overloading. Add it to the canvas as a `forbidden_dependencies` entry with a `why`, and flag it as an ADR candidate. Surfacing smells is a primary output, not a side effect.
5. Update `{doc_root}/INVENTORY.md` (doc status, findings).
6. Rebuild the bundle and start the viewer, so the new context shows up. Follow step 8 of decisions mode, including Present for review.

**Vocabulary check:** When `DDD-VOCABULARY.md` exists at the repo root,
load it where the mode names districts or terms. For a foreign target
the vocabulary lands in the bundle, at `<bundle-dir>/DDD-VOCABULARY.md`,
matching the odyssey skill's `references/baseline-derivation.md`
discipline. When it
is absent, state the absence in the run's output. This mode writes no
glossary.

**Output:** `canvas.md` plus `boundary.yaml` for the context, an updated INVENTORY, and a list of surfaced ADR candidates, under `{doc_root}`. Minimum bar: `references/standard.md` §8.

### Debug Mode

**Scope:** Diagnose the root cause of a specific failure or bug. Does not implement the fix.

**Workflow:**
1. Reproduce the bug first, inside the repo. A hypothesis about an unreproduced bug is a guess.
2. Diverge hypotheses: run divergent exploration per `references/divergent-exploration.md` using the **debug frame set** (§3).
3. The critic ranks surviving hypotheses by **cheapest discriminating test**, not by likelihood. `references/divergent-exploration.md` §4 defines this override.

4. Run that test, inside the repo.
5. Converge on a root cause, or re-diverge on the surviving hypotheses if the test does not resolve it.

**Vocabulary check:** Same as decisions mode. This mode writes no glossary.

**Output:** A root-cause statement, the evidence, the specific discriminating observation that confirmed it, a recommended fix, and a regression test that would have caught it. This mode delivers diagnosis and a recommended fix, not the fix itself. It writes no report directory.

## Report Generation

When you produce human-consumable deliverables, follow these rules:

1. **Default to HTML.** Follow the structure of the templates in `references/reports/`.
2. **Copy the design system:** Use the ivory/slate/clay palette from `assets/design-system.css`. Keep it self-contained, with no external dependencies.
3. **Include a `.prompt-box`** in the page header. Document the scan parameters and the command that generated the report.

4. **Generate the Technical Report (B) first, then the Founder Report (A).** The Technical Report contains the "Technical Report Summary" section. The Founder Report contains the "Executive Summary." Founder findings translate Technical Report findings. Lock the technical evidence before you translate it.

5. **Link bidirectionally:** Link every founder finding to its technical counterpart through an anchor (`#SEC-01`), and link back the same way. Filenames follow `architecture-review-YYYY-MM-DD-technical.html` and `architecture-review-YYYY-MM-DD-founder.html`. The two reports link to each other with relative hrefs, so keep them co-located in `docs/architecture/review/`.
6. **Add copy buttons:** Include "Copy AI prompt" buttons on founder findings, using inline JS clipboard.

7. **Reference templates:** Consult `references/reports/architecture-review-TECHNICAL-TEMPLATE.html` and `references/reports/architecture-review-FOUNDER-TEMPLATE.html` for the exact component structure: severity badges, score bars, impact tags, evidence blocks, and phased plan cards.
8. **Technical Report Summary, not Executive Summary.** The top section of the technical report carries the title "Technical Report Summary." It summarises the P0/P1/P2 counts and the audit scope. The Founder Report has the "Executive Summary."

9. **AI prompts reference the technical report filename.** Every AI prompt block in the Founder Report must reference the technical report filename. For example: "Load the full technical context from `architecture-review-YYYY-MM-DD-technical.html` before implementing." This lets a coding agent load the complete evidence.

10. **No developer-hour estimates in founder findings.** Do not estimate hours or days. Instead, categorise every finding as one of: `Bugfix`, `Small Change`, `Medium Change`, `Large Feature or Migration`. Count findings by category in a summary table at the top of the Remediation Plan section.

11. **Large items require a solution design document.** Every finding categorised as `Large Feature or Migration` must include a note: "Before coding: produce a solution design document referencing `architecture-review-YYYY-MM-DD-technical.html`. The coding agent must load the full technical report for context before implementation."
12. **Founder finding structure.** Each founder finding must contain six parts:

    - A right-aligned severity badge (`Blocking` / `Warning` / `Plan` / `Pass`).
    - Domain and business impact tags.
    - "What We Found," which describes the discovery in plain language.
    - "Impact If Not Fixed," the business consequence.
    - The AI prompt with a copy button.
    - The size category badge.

## Impact Taxonomy for Founder Reports

Give every finding in the Founder Report exactly one **domain** tag and one **business impact** tag:

| Domain | Business Impact |
|---|---|
| **Security** -- vulnerabilities, auth gaps, data exposure | **Compliance** -- GDPR, SOC2, contractual data handling |
| **Scaling** -- performance bottlenecks, resource exhaustion | **Reputational** -- customer trust, public incidents |
| **Maintainability** -- code structure, docs, dependency health | **Financial** -- blocked fundraising, churn, downtime cost |
| **Technical Debt** -- deferred structural fixes (subsumed under Maintainability but surfaced separately to justify urgency) | |

Clean categories render as `.bubble.pass` with a "PASS" badge. Do not silently omit clean areas.

## Size Categorisation

Tag every finding in the Founder Report with exactly one size category:

| Category | Definition | Requires Solution Design |
|---|---|---|
| **Bugfix** | A single, bounded fix with no structural changes. One file, one function, one line. | No |
| **Small Change** | A contained change affecting 2-5 files. No new dependencies or architecture shifts. | No |
| **Medium Change** | A cross-module change requiring coordination across 5-15 files. May introduce new patterns. | No, but recommended |
| **Large Feature or Migration** | Structural refactoring, framework migration, or multi-service changes. >15 files or >500 lines delta. | **Yes** -- must produce a solution design document before coding |

Render the size category as a `.tag` next to the severity badge.

## Scoring Rubric

Do not fabricate health scores. Compute category scores from the actual findings counts.

### Severity and Category Mapping

The saas checklist (`references/saas-checklist.md`) rates a finding with its own scale and category names. Map each finding before you count it. Apply the checklist's escalation rules (its Section 12) first, then map the result.

| Checklist severity | Counts as |
|---|---|
| Critical | `P0` |
| High | `P1` |
| Medium, Low | `P2` |
| Informational | Not counted. List it as a note. |

The Founder Report shows each level as a badge. The badge changes no score.

| Level | Founder badge |
|---|---|
| `P0` | `Blocking` |
| `P1` | `Warning` |
| `P2` | `Plan` |
| No finding in a category | `Pass` |

| Checklist `category` | Scoring category |
|---|---|
| `security`, `cloud_platform` | Security |
| `architecture` | Architecture |
| `quality` | Code Quality |
| `performance` | Scaling |
| `observability` | Maintainability |
| `business_risk` | Technical Debt |
| `testing` | Testing |

Four findings go to another category than their row:
- A `security` finding about dependencies or supply chain counts under Dependency Health.
- A `quality` finding about documentation or onboarding counts under Maintainability.
- A `business_risk` finding about a single point of failure counts under Architecture.
- A vocabulary finding from step 10 counts under Maintainability.

The checklist's Phase 4 scorer belongs to its 5-phase pipeline (Section 10), which architect review mode does not run. It uses 14 categories and its own weights. If a run uses the pipeline anyway, do not report its score. The reported score comes only from the P0/P1/P2 counts and `compute_scores.py`, below.

### Category Score Formula

```
deductions = (P0_count * 12) + (P1_count * 7) + (P2_count * 3)
deductions = min(deductions, 55)  -- hard cap to prevent floor-hitting
score = 100 - deductions
```

- A single P0 drops a category by 12 points (to 88).
- Two P0 plus three P1 drops it by 45 (to 55).
- The only way below 50 is if raw deductions exceed 55 (hard cap), roughly equivalent to 4+ P0 or 7+ P1.

### Weights (8 categories)

| Category | Weight |
|---|---|
| Security | 25% |
| Architecture | 20% |
| Code Quality | 15% |
| Scaling | 15% |
| Maintainability | 10% |
| Technical Debt | 5% |
| Dependency Health | 5% |
| Testing | 5% |

Compute the **Overall Score** as a weighted average. Grade mapping: ≥90 A, ≥75 B, ≥60 C, ≥50 D, <50 F.

### Rendering Rule

In the Founder Report, each category bar must carry a `title` or tooltip that shows: `(1 P0, 2 P1, 0 P2 → 74/100)`. The number is never bare.

### Scripted Computation (preferred)

Instead of asking the LLM to compute scores, emit a JSON snippet of P0/P1/P2 counts and pipe it through the scoring script below:

```bash
uv run "${CLAUDE_PLUGIN_ROOT}/scripts/compute_scores.py" <<'EOF'
{"Security": {"P0": 0, "P1": 1, "P2": 0}}
EOF
```

Pipe the JSON on stdin. Do not write a `scores.json` file into the repo.

`${CLAUDE_PLUGIN_ROOT}/scripts/html_to_pdf.py` converts a finished HTML report to an A4 PDF and requires playwright.

**Input JSON shape:** Supply counts for any subset of the 8 categories. An omitted category defaults to zero findings (score 100), and the script lists it under `defaulted` in its output, so a partial payload stays auditable. Category names are case-sensitive and must match one of the 8 exactly. An unrecognised name is a hard error, not a silently ignored key. The eight names are exactly: `Security`, `Architecture`, `Code Quality`, `Scaling`, `Maintainability`, `Technical Debt`, `Dependency Health`, `Testing`. The script rejects a lowercase `"security"`, for example.

```json
{
  "Security":          {"P0": 2, "P1": 3, "P2": 1},
  "Architecture":      {"P0": 0, "P1": 2, "P2": 1},
  "Code Quality":      {"P0": 0, "P1": 0, "P2": 0},
  "Scaling":           {"P0": 0, "P1": 1, "P2": 0},
  "Maintainability":   {"P0": 0, "P1": 0, "P2": 0},
  "Technical Debt":    {"P0": 0, "P1": 0, "P2": 0},
  "Dependency Health": {"P0": 0, "P1": 0, "P2": 0},
  "Testing":           {"P0": 0, "P1": 0, "P2": 0}
}
```

**Output JSON shape:** `category_scores` (deductions, raw, capped boolean, score, tooltip). `overall` (weighted_score, grade, formula). `defaulted` (the list of categories omitted from the input). If the report generator states "eight categories assessed," it must reconcile that claim against `defaulted`. A category that defaulted was not scanned. Reporting it as a clean pass would be a false assurance in a security-bearing report.

If the script is unavailable, fall back to manual computation.

## Domain-Driven Design Assessment

In Review and Maintenance modes, run a lightweight DDD boundary check in the Architecture section:

1. **Scan import graphs.** Flag a `P2` architecture finding if any module is both imported by 8+ domain subdirectories and imports back from 8+ subdirectories. This is bidirectional coupling, or a god class.
2. **Scan term overloading.** Flag a `P2` architecture finding if the same symbol (for example, `Bank`, `Entity`, `User`) appears in more than 100 cross-module references. It must also show 2 or more semantically distinct usage patterns, for example aggregate root versus database row versus configuration namespace.

3. **Scan schema leakage.** Flag a `P2` architecture finding if a domain package imports the `storage`, `models`, or `schema` module of another domain directly. This bypasses an explicit contract or domain event.
4. **Scan for anti-corruption layers.** Flag a `P2` architecture finding if subdomains communicate through a shared database schema. The finding applies whenever domain events, messages, or explicit adapter interfaces are absent.

If any of checks 1-4 trigger, surface a dedicated DDD finding. Recommended remediation: produce a bounded-context glossary and a context map before you decompose god classes or extract services.

## Historical Trending

**Prior scan detection** (Review and Maintenance modes). Look in these two directories only, and never scan the repo unbounded:
1. `docs/architecture/review/`, the current location.
2. `docs/architecture-reviews/`, a legacy location that older versions of this skill wrote to.

Match the technical report of each earlier scan. Its name is `architecture-review-YYYY-MM-DD-technical.html`. A repo slug before the date is allowed, as in `architecture-review-<slug>-YYYY-MM-DD-technical.html`. Ignore a report that has today's date, because this run overwrites it. Sort the matches by the date in the filename. The newest date wins across both directories. On a tie, `docs/architecture/review/` wins. Say which file you compared against, and where it was.

Compare with that prior scan:

- **NEW** -- a finding not present in the prior scan
- **ESCALATED** -- severity increased since the prior scan
- **STABLE** -- same severity, still present
- **RESOLVED** -- present in the prior scan, absent now

Render the comparison in a table with color-coded status tags. Mark prior scan findings with no current match as "RESOLVED." Mark current findings with no prior match as "NEW."

## Security in Review and Maintenance

Review and Maintenance modes **must** read `references/corpus/principles/security/*`. This is not optional. The bundled corpus of the skill includes 14 dedicated security principle cards. They cover tenant isolation, input validation, secrets management, API security, supply chain, and cloud and platform concerns. They also cover layer boundaries, XSS/CSRF/CSP, SSRF and deserialization, cryptographic key management, RBAC/ABAC, audit logging, frontend security, and file upload and API hardening.

**"Read" is not "read in full," per ADR-0021's addendum.** Read the first ~30 lines of all 14 files unconditionally, for any review or maintenance task — this is what "must" and "not optional" bind to, and it is never skipped. Each file's front matter (`id`, `name`, `category`, `canonical_tags`, `sources`, `summary`) sits inside that first ~30 lines, ahead of its worked before/after examples, across every one of the 14 files. That summary is the checkable signal for whether the category has applicable surface area in the codebase under review.

Escalate a file to a full read when its summary shows the category applies, or when applicability is ambiguous. Skip a file's remainder only when the summary clearly rules the category out — for example, `file_upload_api_hardening.yaml` describes upload-endpoint risk, and the codebase under review has no upload endpoints. **Default to reading the full file on ambiguity, never to skipping it.** This is the opposite bias from `book-index.md`'s Tier 2 escalation, deliberately: a book's cost of being wrong is worse engineering advice; a security category's cost of being wrong is a missed finding in a report this skill's own scoring rubric weights at 25%, the highest of any category, and ties to compliance impact (GDPR, SOC2) in the Impact Taxonomy above.

## Quick Reference

| File | Purpose |
|---|---|
| `references/corpus-index.md` | Symptom-keyed index to ~170 corpus YAML files. Read this first before loading any corpus. |
| `references/stacks/README.md` | Stack card contract: detection precedence, card fields, STUB convention. Per-stack cards (`python-fastapi`, `react-typescript`, `nextjs`, `generic`) live beside it. |
| `references/decision-records.md` | Decisions mode: 42010 record schema, state machine + legal transitions, delivers facet, integrity rules |
| `references/architecture-documentation.md` | Describe mode: bounded-context authoring procedure (canvas, boundary record, verification discipline) |
| `references/options-mode.md` | Options mode: the seven-stage procedure, the ground table, the lenses, the report structure, the decision forms, the hand-off |
| `references/reports/options-report-TEMPLATE.html` | Template of the options report: ten anchors, three SVG figures, decision forms with copy buttons |
| `${CLAUDE_PLUGIN_ROOT}/scripts/check_options_report.py` | Validator of the options report. It checks form only, not truth. |
| `references/divergent-exploration.md` | Diverge/focus engine used by design, review, and debug modes: pre-flight abort gate, three frame catalogues, separate critic pass (scores, traps, agreement, starred survivors), output schema |
| `references/templates/adr-template.md` | Canonical ADR skeleton (scripts validate against this shape) |
| `references/templates/canvas-template.md` | Canonical Bounded Context Canvas skeleton (8 sections + C2/C3) |
| `references/templates/boundary-template.yaml` | Canonical machine-diffable boundary record schema |
| `references/reports/architecture-review-TECHNICAL-TEMPLATE.html` | Visual reference for Technical Report layout, severity bubbles, evidence blocks, module tables |
| `references/reports/architecture-review-FOUNDER-TEMPLATE.html` | Visual reference for Founder Report layout, score bars, impact tags, AI prompt blocks, phased plan |
| `${CLAUDE_PLUGIN_ROOT}/scripts/compute_scores.py` | Deterministic scoring engine. Pipe P0/P1/P2 counts JSON → get exact scores and grades. |
| `${CLAUDE_PLUGIN_ROOT}/scripts/html_to_pdf.py` | Converts a finished HTML report to an A4 PDF. Requires playwright. |
| `references/saas-checklist.md` | SaaS codebase review checklist: detection commands, remediation patterns, 5-phase scanner pipeline |
| `references/harness-security.md` | LLM-harness security detection rules |
| `references/agent-legible-principles.md` | 4 agent-legibility principles with before/after examples |
| `references/mechanical-enforcement.md` | 5 grep-checkable CI rules |
| `references/book-index.md` | Catalog of 14 vendored books, each in nano/mini/full tiers. Tier 2 fallback: load a minimum of 3 nano excerpts, then escalate any one book to mini or full only when it's judged to matter (ADR-0021). |
