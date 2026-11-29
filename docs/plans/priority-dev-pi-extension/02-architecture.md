# Architecture: The priority reader runs in Pi and OMP, and a coding agent can read a session

Grounded in `docs/architecture/designs/priority-dev-pi-extension/contracts.md`,
`intent.json`, and ADR-0053. The planned orchestrator adds detail to
`priority-dev/docs/design/components.md` sections 2 and 3.2 and to
`schemas.md` sections 4 to 8, and does not replace them.

## Layout

priority-dev is distributed apart from cobuilder-plugin. Every part of the
priority reader lives in `priority-dev/`. The Python project stays at the
root of `priority-dev/`, so `priority_dev_dir` and `uv run priority` do not
change. The product name stays `cobuilder-priority`. Epic E0 makes the
moves and the renames, with no change of behaviour.

Naming rule, from the DDD books that architect review mode loads: a folder
or file name uses a glossary term or states the result of the file, never a
technical role such as `models`, `runner`, `config`, or `pipeline` (Evans,
"Modules"; Clean Architecture on generic `core` and utility folders). Each
line gives the result. "was" names the file today.

```
priority-dev/
├── pyproject.toml   package.json   .claude-plugin/marketplace.json
├── src/priority/
│   ├── cli.py                  The `priority` commands: read the arguments, run one job, print JSON
│   ├── model_settings.py       Which model, endpoint, and key each call uses (was config.py)
│   ├── call_log_folder.py      The log folder of one run; a stopped run removes it (was run_folder.py)
│   ├── transcripts/            Turns a session file from any harness into one priority transcript
│   │   ├── host_transcript_dialect.py       Names the dialect of a session file from its session header
│   │   ├── priority_dev_transcript_writer.py Writes the priority transcript: session id, leaf id, dialect, records in order
│   │   ├── from_claude_code.py     Reads a Claude Code session into records for the writer
│   │   └── from_pi.py              Reads a Pi or OMP session, on its active branch, into records for the writer
│   ├── brief/                  Writes the stop brief that the model reads
│   │   ├── builder.py              Writes the brief of the stop that find_stop.py picks
│   │   ├── find_stop.py            Finds the stops, the ask, and what came after the stop (E2, from transcript.py)
│   │   ├── stop_brief.py           The stop brief and its items (was models.py)
│   │   ├── fit_budget.py           Shortens older tool items until the brief fits (was shrink.py)
│   │   ├── open_questions.py       Reads and checks the open-question file (was questions.py)
│   │   └── redact.py               Removes keys, tokens, and secrets
│   ├── interpreter/            The model calls: the DSPy signatures and modules
│   │   ├── propose_stop.py         The ProposeStop instruction that GEPA rewrites (was signatures.py)
│   │   ├── interpret_stop.py       One ProposeStop call; each failure becomes an abstain (was module.py)
│   │   ├── digest.py               The Digest call that sums up a finished run
│   │   ├── shrink_item.py          One Shrink call that shortens one older tool item (was shrink.py)
│   │   ├── steps.py                The 13 step kinds and the question of a proposal (was models.py)
│   │   └── call_log.py             One JSON line for each model call (was calls.py)
│   ├── reading/                Gives one Reading for one session file
│   │   ├── read_session.py         Digest brief, digest, interpreter brief, proposal, Reading
│   │   ├── program_scores.py       Says whether the program's score holds for this dialect
│   │   └── digest_store.py         The latest digest of each session (was ../digest_store.py)
│   ├── optimiser/              Compiles a better interpreter program on the train sessions
│   │   ├── compile_program.py      One optimiser run (was optimise.py)
│   │   ├── compare_report.py       The comparison report and the rescore rows (was optimise_report.py)
│   │   ├── gepa_evidence.py        The evidence of one GEPA run (was gepa_log.py)
│   │   ├── gepa_proposer.py        The instruction proposer with its schema guard
│   │   ├── proposer_reference.py   The reference text that the reflection model reads
│   │   ├── payload_diff.py         The typed diff of a reference and an output (was structure_diff.py)
│   │   ├── train_set.py            One example for each train stop (was trainset.py)
│   │   ├── val_set.py              The GEPA validation stops (was valset.py)
│   │   └── set_mix.py              The repository and kind mix of a set of stops (was valset_mix.py)
│   ├── evaluation/             Scores the interpreter against the labelled fixture set
│   │   ├── score_split.py          Scores one split (was runner.py)
│   │   ├── judge/                  The judge model and its agreement bar
│   │   │   ├── grade_payload.py        Grades a predicted payload against its reference (was judge.py)
│   │   │   ├── agreement_bar.py        `priority judge-check` (was judge_check.py)
│   │   │   ├── agreement_checkpoint.py The resume file of judge-check (was judge_check_store.py)
│   │   │   └── probe_copies.py         The code-made copies of the closed-field probe (was judge_probe.py)
│   │   └── check, compact, demos, eval_report, labels, metric, payload_rules, split   (unchanged)
│   └── replay/                 Replays recorded transcripts and writes the go or no-go report
│       └── replay_folder.py        The last stop of each transcript of a folder (was runner.py)
├── tests/                      The Python tests, one folder for each folder of src/priority
│   ├── cli/                    The `priority` commands and the root files (model_settings, call_log_folder)
│   ├── transcripts/            Dialect, the two transcript adapters, the writer; snapshots/ holds the brief hashes
│   ├── brief/                  The stop brief, find_stop, fit_budget, open_questions, redact
│   ├── interpreter/            The DSPy calls, with a stub model
│   ├── reading/                read_session, program_scores, digest_store
│   ├── optimiser/              The optimiser run and its report
│   ├── evaluation/             Scoring, labels, split; judge/ for the judge files
│   ├── replay/                 The replay and its report
│   ├── install/                /cobuilder-priority:install writes the reader settings
│   └── support/                Shared test helpers (the *_support.py files)
├── core/                       Glossary "Priority core": the same cards and drafts in every host
│   ├── cards_generation/       Reading types, card view, draft text, plain names, answer labels
│   ├── queue_reader/           The reader queue and the pending record: one reading at a time
│   ├── policy_execution/       evaluate: may an answer go without a press (E9)
│   ├── golden_readings/        Golden readings that every host adapter test reads
│   └── host_ports.ts           The process, store, and clock that each host supplies
├── hosts/
│   ├── claude-code/            The Claude Code plugin; core → ../../core
│   └── pi/                     The Pi package for Pi and OMP; core → ../../core
├── orchestrator/               Planned (E8–E10): the Pi Durable app that answers or notifies
├── program-scores.json         The score of each program on each dialect (E4)
└── probes/ tools/ fixtures/ reports/ docs/   unchanged
```

The structure findings record gave the reasons. The record cannot resolve
`priority.*` imports under `src/`, so it was run again on a copy with
`priority/` at the root:

| Folder | Files | Cohesion | Note |
|---|---|---|---|
| `src/priority` (root) | 14 | 0.37 | Lowest. Nine files reach only `optimise` or each other: the optimiser |
| `brief` | 7 | 0.60 | |
| `evaluation` | 14 | 0.56 | Four `judge` files form a name-stem cluster |
| `interpreter` | 7 | 0.56 | |
| `replay` | 8 | 0.67 | |
| `tests` | 76 | 0.90 | Over the folder limit of 20 |

The twin-name findings name `config.py`, `models.py` (twice), `runner.py`
(twice), `report.py`, and `shrink.py` (twice). The renames remove each twin.

## Fit

| Module | Status | Role | Epic |
|---|---|---|---|
| `plugins/cobuilder-priority/` | moved | Becomes `priority-dev/hosts/claude-code/`. Its unused `shared` symlink goes | E0 |
| `priority-dev/.claude-plugin/marketplace.json` | new | The priority-dev marketplace. Install key `cobuilder-priority@priority-dev` | E0 |
| `.claude-plugin/marketplace.json` (cobuilder-plugin) | changed | Drops the `cobuilder-priority` entry | E0 |
| `plugins/cobuilder-full-lifecycle/scripts/priority_settings.py` | moved | Becomes the install command of the Claude Code plugin, `/cobuilder-priority:install`. The umbrella install drops its reader settings step | E0 |
| `tests/test_plugin_manifests.py`, `tests/test_install_priority_settings.py` | changed | The manifest test drops `cobuilder-priority` from the hooks allow list. The settings test moves to `priority-dev/tests/install/` and uses the new key | E0 |
| `priority-dev/src/priority/` and `priority-dev/tests/` | moved | The renames and folders of the layout, and one test folder for each folder | E0 |
| `CLAUDE.md`, `README.md`, ADR-0016, ADR-0051 | changed | Drop `cobuilder-priority` from the plugin list of cobuilder-plugin. Name the priority-dev marketplace | E0 |
| `priority-dev/src/priority/transcripts/` | new | `host_transcript_dialect.py` names the dialect from the session header. `from_claude_code.py` takes the read part of `brief/transcript.py`. `from_pi.py` reads Pi and OMP session trees and walks the active branch. `priority_dev_transcript_writer.py` writes the priority transcript from their records. The Claude Code path must give byte-identical briefs on the 56 scored stops | E2 |
| `priority-dev/src/priority/brief/builder.py` | changed | Reads only the priority transcript. Drops earlier `priority read` output from the next brief | E2 |
| `priority-dev/src/priority/reading/digest_store.py` | changed | Keys digests on the session id, not the file stem | E2 |
| `priority-dev/src/priority/reading/read_session.py` | new | `priority read`: one parse, the digest brief and `DigestRun`, the interpreter brief and `Interpreter`, then one Reading | E3 |
| `priority-dev/src/priority/cli.py` | changed | Adds the `read` command, which calls `reading/read_session.py`. `digest` and `interpret` keep their flags | E3 |
| `priority-dev/program-scores.json`, `reading/program_scores.py` | new | E4 writes the score of each program on each dialect. `program_scores.py` sets `score_holds` on each Reading | E4 |
| `priority-dev/core/` | new | TypeScript, in `cards_generation/`, `queue_reader/`, `policy_execution/`, and `golden_readings/`: Reading types, plain names, answer labels, card view model, draft, reader queue, pending record, ports, golden readings, later `evaluate` | E5, E9 |
| `priority-dev/hosts/claude-code/hooks/` | changed | Moves onto the core. Keeps every behaviour of ADR-0051 and ADR-0052. Its 25 test files stay unchanged | E5 |
| `priority-dev/hosts/pi/` | new | The Pi package for Pi and OMP: stop hook, pane component, commands, `priority_read` tool, question hook, settings, install manifest | E6, E7 |
| `docs/architecture/contexts/{cobuilder-priority,priority-core,priority-dev}/boundary.yaml` | changed, one new | `boundary_check.py` allows one `path` per record. `cobuilder-priority` covers `priority-dev/hosts`. A new `priority-core` record covers `priority-dev/core`. `priority-dev` covers `priority-dev/src`. The host adapters may import the core | E0, E5, E6 |
| `priority-dev/orchestrator/` | planned | Child hook, advisor, actuator, notifiers. `evaluate` stays in the core. Probe E8 picks its route | E8–E10 |

Boundaries that hold: nothing imports the Python package, and each host calls
it as a process (ADR-0045). The core imports no host engine (stack card
`generic`, rule 1). Only `evaluate` may allow an answer that no person
pressed (ADR-0053).

## Endpoints

No network endpoint. The interfaces are a command, a tool, and host events.

| Interface | Form | Purpose |
|---|---|---|
| `uv run priority read <session-file> [--program] [--log-dir] [--open-question] [--stop]` | CLI, JSON on stdout | Agent mode. One Reading for one session file. The command detects the dialect from the file: after any leading `title` lines (OMP writes one), a line with `type: "session"` is `pi` (Pi and OMP), and any other file is `claude-code`. No flag sets the dialect |
| `priority_read` tool | Pi and OMP tool, `{ session_file?, open_question? }` → `details: Reading` | Agent mode inside a Pi or OMP session |
| `/priority-on`, `/priority-off`, `/priority-pane` | Pi and OMP commands | The switch and the pane |
| `alt+p` | Pi shortcut (probe E1 checks OMP) | Focus the pane |
| Stop events | Pi `agent_settled`, OMP `session_stop` (main session) | Start a reading. Dedupe by session id plus leaf id |
| Question hook | Pi: the package's `AskUserQuestion` tool. OMP: the built-in `ask` tool, only if probe E1 shows it can be held | Hold a main-loop question in the pane |
| Orchestrator messages (planned) | `child.reading`, `child.question`, `orchestrator.answer` | contracts.md, "Orchestrator messages" |

## Data

No database table. Three stores, all local:

- **Session entries (Pi and OMP).** The core's store port writes
  `priority.reading` and `priority.mark` entries with `pi.appendEntry`. They
  follow the branch, and the adapter rebuilds them at `session_start`.
- **The Claude Code store.** `$.store` as today, keys `readings:<session>`,
  `marks:<session>`, `pending:…`, `asked:…`. The move onto the core keeps the
  keys.
- **priority-dev files.** The digest store under `--log-dir`, keyed by
  session id. `program-scores.json` with the score of each program on each
  dialect. `reports/logs/live/` for call records and question files, which
  Git ignores.

New data shapes (contracts.md, "Data models"): the priority transcript, the
three new Reading fields (`host`, `dialect`, `score_holds`), the program
scores, and the golden readings. Planned: the policy file
`priority-policy.json` and the authorization record.

**Score holds.** D1 scored 0.654 on 56 labelled Claude Code stops. That score
is the only proof that D1 proposes well, and it covers only the
`claude-code` dialect. E4 scores D1 on a labelled sample of Pi and OMP stops
and writes the result to `program-scores.json`, for each pair of program
hash and dialect. The score holds when its interval for the difference from
0.654 reaches zero or above, the rule of abort gate 3. A group under 5
sessions gives no interval, so its score does not hold. E4 also records the
56-stop score of D1 for `claude-code`, which is the baseline and holds. A
pair with no entry does not hold. `score_holds` has two uses: the pane shows the tag
`score unproven`, and `evaluate` never allows an answer without a press on a
Reading whose score does not hold.

## Flow

The primary path, one turn end in Pi or OMP with the reader on:

1. The agent ends a turn. Pi fires `agent_settled`, or OMP fires
   `session_stop`. The Pi package checks the switch and the dedupe key, and
   returns at once. It never blocks the stop.
2. The package hands the stop to the core's reader queue. The queue keeps
   one reading at a time and only the newest waiting stop. It writes a
   pending record first.
3. The queue calls `uv run priority read <session-file>` through the
   process port, in the `priority_dev_dir` checkout.
4. In priority-dev, `cli.py` only parses the arguments and calls
   `reading/read_session.py`, which runs these steps:
   - `transcripts/host_transcript_dialect.py` names the dialect.
     `transcripts/from_pi.py` reads the session tree, and
     `transcripts/priority_dev_transcript_writer.py` writes the priority
     transcript.
   - `brief/builder.py` builds the digest brief in plain Python: it finds
     the stop, redacts secrets, keeps the items in order, and adds the
     stored digest. When this brief is over its token budget, it calls the
     DSPy predictor of the `Shrink` signature on older tool items, as
     `priority digest` does today.
   - The DSPy module `DigestRun` runs `dspy.Predict(Digest)` on the digest
     brief and gives a `RunDigest`. `read_session.py` stores it.
   - `read_session.py` builds the interpreter brief from the same priority
     transcript, with the new digest as the current run and with no shrink
     model, as `priority interpret` and the scoring path do today. An
     over-budget brief therefore gives an abstain, not a shrunk brief, so
     D1 reads the input behind its 0.654 score. The DSPy module
     `Interpreter`, with the saved D1 program loaded, runs
     `dspy.Predict(ProposeStop)` and gives the status, the steps, and the
     priority.
   - `reading/program_scores.py` sets `score_holds`, and the command prints
     one Reading.
5. The queue saves the Reading through the store port and clears the
   pending record.
6. The package sets the status line, shows notify steps above the editor,
   raises a toast when the reading needs the engineer, and redraws the pane.
7. The engineer presses `alt+p`, selects steps, and presses `s`. The core
   builds the draft. The package calls `pi.sendUserMessage(draft)` and
   records `sent` on the mark.

Agent mode: a coding agent runs `priority read <session-file>`, or calls
the `priority_read` tool, and gets the same Reading as JSON. No pane draws.

Planned orchestrator path (E8–E10): a child's stop hook produces a Reading
and sends `child.reading`. The advisor proposes an action. `evaluate`
decides. The actuator writes an authorization record, checks again, and
sends with `submit`, `steer`, or `signal`. ASK and DENY open an attention
item that a notifier sends.

## External

| External | Use | Configuration |
|---|---|---|
| priority-dev checkout and `uv` | The reader runs `priority read` there | settings file `~/.config/cobuilder-priority/settings.json`: `priority_dev_dir`, `program`, `timeout_seconds`, optional `llm_api_key` |
| The model service of priority-dev (OpenRouter) | Two model calls per reading, `Digest` and `ProposeStop`, as today. A `Shrink` call runs only for an over-budget digest brief | `LLM_API_KEY` from the settings key, else `priority-dev/.env` |
| Pi (`@earendil-works/pi-coding-agent` 1.6) | Host. Peer dependency of the Pi package | `pi install ./priority-dev/hosts/pi` |
| OMP (`omp` 19.1) | Host. Loads the Pi package unchanged | `omp plugin link ./priority-dev/hosts/pi`, or `extensions:` in `~/.omp/agent/config.yml` |
| Claude Code | Host of the Claude Code plugin | `/plugin marketplace add ./priority-dev`, then `/plugin install cobuilder-priority@priority-dev`, then `/cobuilder-priority:install` |
| Pi Durable 1.6 and Cloudflare `agents` 0.34 `PiHarness` (planned) | Orchestrator runtime | pinned minor version; route chosen by probe E8 |
| Notifier channels (planned) | Web Push, Slack, or email from the orchestrator | chosen in E10 |

No new webhook. The new environment variable is only `LLM_API_KEY`, which
the reader already passes today.
