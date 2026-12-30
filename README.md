# CoBuilder

CoBuilder is a family of Claude Code plugins that keeps engineers in charge of what their coding agents do. People design, review, and approve each change to the code. Agents work with them at every stage.

Everything runs in your own Claude Code session, against your own checkout. Your repo stays on your machine.

| Area | Command | What you get |
|---|---|---|
| Architecture | `/architect:design` | A design record: intent, challenge, draft PR, runtime diagram |
| Implementation | `/implement:start` | Four approval gates, then one tested slice at a time |
| Review | `/pr:generate` | An author interview, an assessment, and the pull request |
| Review | `/pr:review` | A four-level story of each merged PR, with art and voice |
| Review | `/artifact:view` | One viewer for designs, decisions, builds, and PRs |
| Maintenance | `/architect:review` | A scored audit of security, architecture, and quality |
| Maintenance | `/architect:maintenance` | The trend since the last audit, and a backlog |
| Maintenance | `/architect:options` | One HTML report of questions and alternatives for the whole system |
| Maintenance | `/architect:debug` | The root cause of a failure, and a recommended fix |
| Architecture | `/artifact:canvas` | One design as a tldraw canvas with its two diagrams |

---

## Quick start

1. Add the marketplace.

   ```
   /plugin marketplace add bjornslib/cobuilder-plugin
   ```

2. Install every plugin at once. Then restart the session, or enable the plugins from `/plugin`.

   ```
   /plugin install cobuilder-full-lifecycle@cobuilder-plugin
   ```

3. Open the repo you want to work on, and run the setup once.

   ```
   /cobuilder-full-lifecycle:install
   ```

   It installs habit-hooks and its detectors, and proves the coach. It checks for `DDD-VOCABULARY.md`. It shows the default structure config and the crowded folders, and writes `.cobuilder/structure-signals.json` after you approve it. It adds the Hindsight allow rules to your user settings. It also sets up the tracker. It asks for `beads` or `files`, creates `.cobuilder/tracker.yaml`, runs `prepare`, and shows a backfill dry run before it writes. For an existing beads tracker, it takes a snapshot and shows a dry run before each of these steps: `migrate-mapping` for an old mapping, `repair-status` for stale epics and slices, and `strip_goal_stage.py` for the old `stage` in `goal.json`. For the `beads` adapter, install `bd` first (see Prerequisites). It asks before each change.
4. Run a command from the table above.

To start with one job, install one plugin. For example, `/plugin install architect@cobuilder-plugin` gives you the design and review modes.

### Which plugin do I need?

| Plugin | Install it to | Commands |
|---|---|---|
| `architect` | Design changes, audit the repo, and diagnose failures | `/architect:design`, `review`, `maintenance`, `options`, `debug` |
| `implement` | Build a design one slice at a time | `/implement:start`, `debug`, and `install`, which hands over to the umbrella's install |
| `pr` | Open a pull request with intent before the merge, and narrate it after | `/pr:generate`, `review`, `baseline` |
| `artifact` | Read the results in the viewer, publish a PR as a Claude Artifact, or draw a design as a tldraw canvas | `/artifact:view`, `publish`, `canvas` |
| `cobuilder-full-lifecycle` | Get all four, a routing guide, and the one setup command | `/cobuilder-full-lifecycle:install` |
| `cobuilder-memory` | Opt-in. Ask Hindsight what the project decided before, through the `consult` tool and a side pane | `/memory-recall`, `/memory-check` |

The `cobuilder-priority` reader ships separately from the `priority-dev` marketplace at `priority-dev/.claude-plugin/marketplace.json`. See `priority-dev/hosts/claude-code/README.md` for its install and commands. The `priority-dev/` folder also holds a live host, where an orchestrator directs coding agents for you. See [`priority-dev/README.md`](priority-dev/README.md) and [`priority-dev/CLAUDE.md`](priority-dev/CLAUDE.md).

### Live host diagrams

The following diagrams show the live host runtime, the reader flow, the stop-to-steer flow, and the openrig-borrowings design:

![Live host runtime](priority-dev/docs/diagrams/host-runtime.svg)

![Reader flow](priority-dev/docs/diagrams/reader-flow.svg)

![Stop to steer](priority-dev/docs/diagrams/stop-to-steer.svg)

![Openrig borrowings runtime](docs/architecture/designs/openrig-borrowings/diagrams/runtime-architecture.svg)

`architect` and `pr` need `artifact`, so installing either one also installs `artifact`. `implement` needs `architect`, because `/implement:debug` hands off to it. `/implement:install` hands over to `/cobuilder-full-lifecycle:install`. Without the umbrella plugin, it tells you how to install it.

### Prerequisites

| Need | For | Notes |
|---|---|---|
| A git checkout | Every command | All analysis runs locally |
| `uv` and Python 3.10 or later | Every script | Scripts declare their own packages. No venv needed |
| `GEMINI_API_KEY` | `pr` narration: voice always, scene art unless `--art diagram` | Set it in your shell or in your own repo's `.env`. The tool never reads the target repo's `.env` |
| `habit-hooks` | `/implement:start` | Run `/cobuilder-full-lifecycle:install` once. It asks before it installs. `/implement:install` hands over to it |
| Hindsight allow rules | The build loop's slice note, and the opt-in `cobuilder-memory` consult tool | A plugin cannot ship allow rules. `/cobuilder-full-lifecycle:install` finds the missing ones, asks once, and adds them to `~/.claude/settings.json` |
| The `Artifact` tool | `/artifact:publish` | Needs a `/login` session on a paid plan |
| The `tldraw-offline` skill and the tldraw Desktop app | `/artifact:canvas` | Install the skill yourself. The command stops with a message if either is missing. The diagram images also need `npx` and Google Chrome |
| `bd` CLI (Beads), version 1.3.0 or later | Every state write, with the `beads` adapter | Install it system wide, not into the project. Check it with `bd --version`. See the install commands below the table |

Install `bd` with one of these commands:

- macOS and Linux, with Homebrew: `brew install beads`
- Any OS, with npm: `npm install -g @beads/bd`
- macOS, Linux, and FreeBSD, with a script: `curl -fsSL https://raw.githubusercontent.com/gastownhall/beads/main/scripts/install.sh | bash`
- Windows, in PowerShell: `irm https://raw.githubusercontent.com/gastownhall/beads/main/install.ps1 | iex`

Do not use `go install` without CGO. That build supports only server mode.

The `architect`, `implement`, and `artifact view` commands need no API key. The prerequisite check runs first on every `pr` command, so a missing key stops the run before it spends anything.

### Workflow state and the tracker

Workflow state lives in a tracker, not in plan files or `goal.json`. State means the program stage and gates, the epic state and branch, the slice claim, the attempts, the score, and the pull request records. The `00-status.md` and `04-slices.md` state lines are generated. Do not edit them by hand. `goal.json` epics no longer hold `branch`, `pr`, or `state`.

`shared/tracker.py` is the one command for all of it. `.cobuilder/tracker.yaml` picks the adapter. Without that file, every state write exits with code 2. The `implement` plugin also ships a `SessionStart` hook that reminds the agent to use the tracker. State syncs between machines through the git remote, under `refs/dolt/data`. It adds no branch.
In beads, a program is a native `feature`. A pull request record is a `milestone` that `tracks` its epics. Slices are ordered, and native ready (`claim-next`) picks the next slice. Records carry label `cb`, and `external_ref` finds each record. Run `migrate-mapping` for an old tracker.

The tracker also holds the stage of each design. `/architect:design` creates the program record at stage `backlog`, and the stage moves through `set-program-stage`. The index reads the stage from the tracker, and it uses `goal.json` only for an old design. The viewer Work board shows each design with its epics, its slices, the next ready slice, and its pull request records. `/architect:design` and `/implement:start` run `tracker.py doctor` first, and they stop on a legacy mapping or an unreadable tracker. Run `repair-status` to close the stale epics and slices of finished designs. Run `shared/strip_goal_stage.py` to remove the old `stage` from `goal.json` after the tracker holds it.

For the details, read `shared/tracker-usage.md`, ADR-0031, ADR-0040, and ADR-0041.

---

## The CoBuilder method, by area

### Architecture: `/architect:design`

Run it before you write code. The mode reads your repo, interviews you, explores alternatives, and challenges the approach. It cites evidence for each challenge.

The result is a design directory at `docs/architecture/designs/<name>/`:

- `goal.json`, `intent.json`, `narrative.json`, and `assessment.json`
- `pr-draft.md`, the pull request you plan to open
- a runtime architecture diagram in SVG
- an optional `contracts.md` for a public interface

Before it challenges your approach, design mode checks the boundary records of the code the change touches. It describes any context whose record is missing or out of date. The reviewer round fails a design that cites an unchecked boundary.

If you install the opt-in `cobuilder-memory` plugin, design mode asks project memory twice. The first call comes before the hypothesis. It asks what the project decided before. The second call comes before the first challenge. It asks if the leading approach, or one close to it, was rejected before. Without the plugin, design mode says so and continues.

A reviewer subagent checks the draft against a blind rubric before you read it. If `DDD-VOCABULARY.md` does not exist, design mode helps you create it.


### Implementation: `/implement:start`

Run `/cobuilder-full-lifecycle:install` once per repo. It installs habit-hooks for the languages it finds, proves that the coach runs, and adds the Hindsight allow rules after it asks. `/implement:install` hands over to it. Then run `/implement:start` on a design.

Four gates come before any code. You approve each one.

1. Product.
2. Architecture, plus interaction design when the change has a screen.
3. Program design.
4. Slice plan, epic designs, and blind acceptance rubrics.

With the `cobuilder-memory` plugin, the build also asks project memory twice. The first call comes at Gate 1. The second call comes before Gate 3, or before Gate 2 when no design record exists. It finds past module splits, test rules, and conventions. The build writes them into `03-program-design.md`, so the `red` agent reads them. The build records each call in `00-status.md`. Without the plugin, it records `absent` and continues.

Each slice then runs a red, green, and validate loop. The `red` agent writes failing tests. The `green` agent writes the minimum code. The `validate` agent scores the result against a rubric that `green` never saw. A slice is done at a score of 0.90 or higher. A `vocabulary` agent also checks each slice against the glossary, and its notes never change the score.

Check a plan at any time:

```
uv run plugins/implement/scripts/verify_gate.py --plan docs/plans/<slug>
```

#### Sync modes, skipping slices, and program state

Workflow state moves through `shared/tracker.py`, never by hand. The file `.cobuilder/tracker.yaml` names the adapter and has a `sync` key: `async` (the default for beads), `write`, or `off`. The install command writes `sync: async` for beads, and it writes no `sync` key for files. In `async` mode, a write sets a dirty flag and starts a short-lived background worker, `tracker.py sync-worker`. The flag, lock, status, and log files sit in `.cobuilder/` as `sync-dirty`, `sync-lock`, `sync-status.json`, and `sync-worker.log`. The line `sync-*` in `.cobuilder/.gitignore` keeps them out of git. `tracker.py sync` always runs in the foreground. `tracker.py doctor` shows `sync`, `sync_pending`, and `last_sync`.

When an engineer decides to move on from a stuck slice, the build loop runs `tracker.py skip-slice <id> --reason <text> [--outcome skipped|escalated]`. The command closes the slice with that outcome, so later slices unblock. A program closes in beads when its stage is `implemented` or `superseded`, and it is in progress while any of its epics is. Two epic headers with the same id make a plan a conflict.


### Review: `/pr:generate`, `/pr:review`, and the viewer

Review has two moments. `generate` runs before the pull request opens. `review` runs after the merge. Each is useful alone, and they work best together.

#### Before the merge: `/pr:generate`

Run it on a branch with no pull request. It reads the diff, the district map, and the recorded decisions. It then asks only what that evidence cannot answer, usually four to six questions.

The assessment asks four things a diff cannot show:

1. Is the change sensible?
2. Does it help or hurt maintainability?
3. Is it a new pattern, a duplicate, or a reinvention? A duplicate verdict cites the decision or district it duplicates.
4. Will the team regret it?

The verdict is `sound`, `concerns`, or `rework`. It never blocks a merge. The command also records whether the change is `human`, `agent-assisted`, or `agent-generated`, and which parts the author cannot explain.

Pushing a feature branch and opening the pull request are the two GitHub actions. The command pushes the feature branch without asking. It shows you the description and asks before it opens the pull request.

```
/pr:generate --no-create          # write the files, open nothing
/pr:generate --draft              # open a draft
/pr:generate --base develop       # choose the base branch
/pr:generate --prs 73             # assess an open PR
/pr:generate --prs 73 --stage post  # after the merge, compare what shipped to what you said
```

#### After the merge: `/pr:review`

Run it on merged PRs. Each PR becomes a story of four levels: Intent, Problem and Solution, Architecture, and File Changes. The story includes voice narration and architecture decisions that the command extracts in retrospect.

```
/pr:review --prs 73,75
/pr:review --latest
/pr:review --prs 12..18
```

If no baseline exists, the command runs `/pr:baseline` first. A killed run resumes where it stopped, and `--force` regenerates.

Levels 1 to 3 carry a visual. `--art` picks its form:

| Value | Result |
|---|---|
| `both` (default) | Scene art and a Mermaid diagram. The viewer shows the art and lets you toggle to the diagram |
| `diagram` | Mermaid only. No image cost |
| `image` | Scene art only |

If the author ran `/pr:generate` first, `/pr:review` reads the stated intent and rejected options, and it marks the extracted decision `provenance: authored`.

`/pr:baseline` maps the repo into districts and records an inventory. Run it again to refresh. For your own repo, it also writes a verified boundary record for each district. A repo you read with `--repo` gets the lighter map only. Both commands accept `--repo <path>` to target another local checkout. See [Multiple repos](#multiple-repos).

#### Read, share, and draw: `/artifact:view`, `/artifact:publish`, and `/artifact:canvas`

`/artifact:view` serves your bundles on `http://127.0.0.1:62583` and prints the URL. The port is fixed, so a saved review link works after a restart. `--list` shows the bundles, and `--stop` stops the server.

The viewer shows each design, decision, build, and PR on one surface. A Work drawer lists every design by state, with search. A comment ledger anchors review notes to the page. Each level opens with an In Short strip, the level's one-paragraph summary, with a Listen control when audio exists. A link in each section heading, "Read in PR 12 ›", moves between a work item and its PR on the section of the same name.

The Kanban board at `#/board` shows each program in a column for its stage. A program card opens the epics of that program by status, and a slice card opens its epic page with the slice row marked. Find, Order, and Hide shape the board, and the address keeps them. The copy icon of a card puts the start prompt of its next workflow on the clipboard. ADR-0050 records the decisions.

`/artifact:publish --prs 73` flattens one PR into a single HTML file under the 16 MiB Artifact limit. The command lowers compression, and drops audio if it must. It also publishes an index page that links every PR you published. An unchanged PR reports "already up to date". Use `--force` to publish anyway.

`/artifact:canvas --design <name>` draws one design as a tldraw canvas. It writes `<name>.tldraw` into the design folder. The canvas has five zones: Why (with a before/after picture), Landscape, Flow, Structure, and Contract. The rendered level-2 and level-3 diagrams sit beside them. A language review then shortens the card text. Use `--redraw` to replace an existing canvas, `--no-images` to skip the diagrams, and `--no-review` to skip the language review. Git ignores `.tldraw` files, so a canvas stays on your machine.

---

### Maintenance: `/architect:review`, `maintenance`, `options`, and `debug`

A system drifts after it ships. These four commands keep it honest. All four work on the repo you are in and refuse a `--repo` target.

#### Scan: `/architect:review`

Run it to audit the repo for security, architecture, code quality, scaling, maintainability, dependency health, and testing. It writes two linked HTML reports to `docs/architecture/review/`. The technical report lists findings as P0, P1, or P2, with file evidence and a remediation prompt for each. The founder report puts business impact first. Each report carries a 0-100 health score and a letter grade.

#### Track: `/architect:maintenance`

Run it on a schedule. It repeats the audit and compares the result with the last report. Each finding is `NEW`, `ESCALATED`, `STABLE`, or `RESOLVED`. It also keeps an incremental backlog. With no earlier report, the run sets the baseline.

#### Improve: `/architect:options`

Run it when you ask whether the whole system is still shaped right. It writes one self-contained HTML report to `docs/architecture/options/<name>/`. The report holds three diagrams, a list of inquiries, the alternatives for each, and a confidence tag on every claim.

The mode proposes and never decides. Paste the decisions text into `/architect:design`, which records the choice.

#### Diagnose: `/architect:debug`

Run it when a test, a build, or a feature fails and the cause is unclear. It reproduces the failure first. It then lists competing hypotheses and ranks them by the cheapest test that tells them apart. You get a root cause and a recommended fix. The mode never applies the fix. `/implement:debug` runs the same mode from inside a build.

---

## Where output goes

| Location | Holds | Written by |
|---|---|---|
| `docs/architecture/{adr,designs,contexts,review,options}/` | Authored records | Architect modes |
| `docs/plans/<slug>/` | Gates, slice plan, rubrics, and generated status lines. State itself lives in the tracker | `implement` |
| `docs/pull-requests/` | PR descriptions and assessments | `pr:generate` |
| `.cobuilder-architect/self/` | The bundle: derived data, art, audio, viewer copy | `pr` and `artifact` |
| `DDD-VOCABULARY.md` | The one glossary | Design mode |

The bundle holds `story.json`, the record index `data/index.json`, diagrams, scene art, audio, and a copy of the viewer. Commit it. A share link is then the raw GitHub URL.

Authored files live in `docs/`. The bundle holds only derived data. The scripts rebuild the bundle's index from `docs/` with `uv run shared/build_index.py`.

### Multiple repos

With no `--repo`, the bundle lands in `<repo>/.cobuilder-architect/self/`. With `--repo <path>`, the tool writes nothing into that repo. It caches the bundle in your current repo at `.cobuilder-architect/<repo-slug>/`.

Use `--store local` to write into the target repo. Use `--store central` to force the cache.

### Upgrading a bundle

A newer plugin upgrades an older bundle on first use. You do nothing. The upgrade refreshes the viewer, steps the folder layout, and steps the data shape. It never rewrites your authored text. If a step would change an authored field, it writes nothing and names the field. It also backs up `story.json` to `.migration-backup/`, which you should add to `.gitignore`.

Preview an upgrade:

```
uv run plugins/pr/shared/migrate_bundle.py --bundle-dir .cobuilder-architect/self --dry-run
```

An upgrade goes one way. An older plugin reports `unknown-schema-version` for a newer bundle, so update the plugin on every machine that reads it.

---

## Cost

Design, review, build, and the narrative text run on your Claude Code subscription. Voice narration and scene art run on your `GEMINI_API_KEY`. A typical PR makes three voice clips, and three images unless you pass `--art diagram`. The cost runs from a few cents to a few dollars, depending on your Gemini tier.

---

## Deployment

The live host (`priority-dev/hosts/durable/`) runs as one process. It serves a web page and a Telegram bot, and it starts team leads (Pi sessions) on a team lead machine.

### Local deployment

Run the host on your laptop:

```sh
cd priority-dev
cp .env.example .env          # set LLM_PROVIDER, LLM_MODEL, LLM_API_KEY
uv run web_page_host.ts --port 62600
```

- The web page runs on `http://127.0.0.1:62600`
- Set `PRIORITY_TELEGRAM_ALLOW` in `.env` to enable Telegram (comma-separated user IDs)
- Set `TELEGRAM_TOKEN` in `.env` for the bot token
- Set `PRIORITY_REPORT_AT=HH:MM` in `.env` for the daily day report time
- The host reads `priority.yaml` from the current folder for models and repos

Team leads run on the same machine by default. The host starts Pi sessions in a sandbox with `bubblewrap` (network open). The done check runs in a sandbox with no secrets.

### Lightning studio deployment

The production live host runs on a Lightning studio.

| Item | Value |
|---|---|
| Teamspace | `language-model` |
| Studio | `agencheck-voice` |
| SSH | `ssh lightning` (host alias in `~/.ssh/config`) |
| CLI | `lightning` (at `~/.local/bin/lightning`) |

**Open the page** (from `priority-dev/`):

```sh
tools/machines/lightning_studio/open.sh
```

This starts the studio if needed, forwards `127.0.0.1:62600` to the studio's Unix socket `state/web.sock`, and prints the page URL with token. Ctrl-C closes the tunnel. The laptop can close while team leads keep working.

**Deploy** (from `priority-dev/`):

```sh
tools/machines/lightning_studio/deploy.sh [--config <file>]
```

This copies `priority-dev/` to `~/priority-dev-vision/priority-dev/` on the studio (excluding `.env`, `node_modules`, `.venv`, caches, `probes/logs/`, `fixtures/real/`), ends the running host, and runs `on_start.sh`. The `--config` flag copies a config file to `state/priority.yaml`.

**Studio state folder** (`~/priority-dev-vision/state/` on the studio):

| File | Content |
|---|---|
| `store.sqlite` | Host records |
| `store.sqlite.policy.json` | Steer gate policy |
| `priority.yaml` | Config: models and repos |
| `beat` | Host heartbeat (keeps studio awake) |
| `page-token` | Web page token (mode 600) |
| `web.sock` | Unix socket for the web page (mode 600) |
| `host.env` | Optional shell file with `NAME=value` lines (mode 600) |
| `host.off` | When present, studio starts but no host runs |

**`host.env` variables** (on the studio only):

| Variable | Effect |
|---|---|
| `PRIORITY_TELEGRAM_ALLOW` | Telegram user IDs (comma-separated). Required for Telegram. |
| `PRIORITY_TELEGRAM_USER` | Telegram username for day reports. Needs allow IDs. |
| `PRIORITY_REPORT_AT` | Daily day report time `HH:MM` (studio time). Needs allow IDs. |
| `TELEGRAM_API_URL` | Stand-in for Telegram Bot API (tests). |
| `PRIORITY_*_MODEL` | Model overrides: `ORCHESTRATOR`, `INSPECTOR`, `STOP_READER`, `TEAM_LEAD`. |
| `PRIORITY_MODEL_KEY_ENV` | Model key env vars for team leads (default `OPENROUTER_API_KEY`). |
| `PRIORITY_OPENROUTER_IGNORE` | OpenRouter providers to ignore (default `Inworld`). |
| `PRIORITY_GUARD_*` | Idle guard tuning (beat age, uptime, pause, settle, TTY idle, editor idle). |

**Model keys** live only in `~/priority-dev-vision/.env` on the studio (mode 600). Never print or commit them. The host uses the last active line of `OPENROUTER_API_KEY`, `NVIDIA_API_KEY`, and `TELEGRAM_TOKEN`.

**Secrets** for jobs are in the vault `~/priority-dev-vision/secrets/` (one file per name). Add with `tools/add-secret.sh NAME` on the studio. A repo job reads `GITHUB_PERSONAL_ACCESS_TOKEN` from the vault.

**Idle guard**: `tools/idle_guard.sh` stops the studio when the beat is >5 min old, studio >15 min up, no ssh activity 30 min, no editor heartbeat 10 min, no containers. It ends the host, waits 30s, then stops the studio.

---

## Work on CoBuilder itself

```
uv run pytest tests -q                         # Python suite
cd plugins/artifact/viewer && npm run build    # compile the viewer into index.html
cd plugins/artifact/viewer && npm run test     # viewer tests
```

The viewer source lives in `plugins/artifact/viewer/src/`. It uses React, TypeScript, Vite, and Tailwind. The build writes the committed `plugins/artifact/viewer/index.html`, and a test fails if a build does not reproduce those bytes.

`CLAUDE.md` holds the repo layout and the rules for a coding agent. `DDD-VOCABULARY.md` defines every term. `docs/architecture/adr/` holds the decisions. Start with ADR-0016, ADR-0017, and ADR-0025.

### Plugin layout

```
.claude-plugin/marketplace.json    the one marketplace manifest
shared/                            code shared by every plugin, vendored as plugins/<name>/shared
  tracker.py                       the one command for workflow state
  tracker_port/                    the tracker port and its adapters: beads, files, fake
plugins/
  architect/                       design, review, maintenance, options, debug, and the corpus
  pr/                              generate, review, baseline, and the story scripts
  artifact/                        view, publish, and the viewer
  implement/                       start, debug, the coach check, the install hand-over, and the slice agents and hooks
  cobuilder-full-lifecycle/        the umbrella plugin and the install command
  cobuilder-memory/                the opt-in memory mod: a TypeScript hooks module and its tests
priority-dev/
  .claude-plugin/marketplace.json the separate priority-dev marketplace
  hosts/claude-code/              the priority reader: a TypeScript hooks module and its tests
  hosts/durable/                  the live host: an orchestrator and its team leads
```

Only `implement` ships agents. Only `implement` and the `cobuilder-memory` mod ship hooks in this marketplace (ADR-0025, ADR-0039). The separate priority-dev marketplace ships the `cobuilder-priority` hooks module (ADR-0063). The `implement` plugin ships four hook scripts: the `PostToolUse` habit coach, the `SessionStart` tracker reminder (ADR-0041), the `Stop` sync check, and the `SessionEnd` sync flush (ADR-0042). No plugin ships an MCP server. The commands in each plugin are thin. The skills hold the procedures.

### Use the skills in another harness

`scripts/export-agent-skills.sh` copies the plugins' skills into another tool's skill folder. It stamps each copy with its source version and commit, so you can see a stale copy. It refuses to overwrite a file that lacks the stamp. It also copies `shared/` to a `shared/` folder beside the skills. It rewrites each `${CLAUDE_PLUGIN_ROOT}/shared/` path in the copies to a relative path, so the paths resolve outside Claude Code. Put the `shared/` folder and the skills in the same target folder.

```
scripts/export-agent-skills.sh --target /path/to/other-repo/.agents/skills --plugin architect
```

---

## Credits

**habit-hooks.** MIT license, copyright Ivett Ördög and contributors. https://github.com/habit-hooks/habit-hooks. The `PostToolUse` hook in `plugins/implement/hooks/hooks.json` calls its command-line tool after each file the `green` agent writes. We vendor none of its code. Its study, https://github.com/LiinaSuoniemi/prompt-vs-metric-eval by Liina Suoniemi, is the evidence for coaching an agent instead of showing it a bare metric.

**Matt Pocock's skills.** MIT license, copyright Matt Pocock. https://github.com/mattpocock/skills. We borrowed two ideas and no code. The glossary entry format of `domain-modeling` shaped `DDD-VOCABULARY.md`. The separate review axis of `code-review` shaped the `vocabulary` agent.

See `plugins/implement/NOTICE.md` for the full notice.
