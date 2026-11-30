# Program Design: priority-dev-pi-extension

Memory (before Gate 3): absent

Grounded in `docs/architecture/designs/priority-dev-pi-extension/contracts.md`,
ADR-0053, `02-architecture.md` (the layout), and `04-slices.md` (21 slices,
E0 to E10). E8 to E10 are planned: this document lists their files and
types, and the engineer decides after E7 whether they start.

Paths are from the repo root. "was" names the path today. A name inside a
core or host folder that `02-architecture.md` does not list is a new name
set here. The only one that is not an obvious result name is flagged in
"Least confident decisions".

## Files

### E0 — Layout (slices 1, 2)

Move only. No change of behaviour. `priority.config` becomes
`priority.model_settings` in every import, including `tests/conftest.py`.

#### Python source map, `priority-dev/src/priority/`

| Was | Now | Result |
|---|---|---|
| `config.py` | `model_settings.py` | Which model, endpoint, and key each call uses |
| `run_folder.py` | `call_log_folder.py` | The log folder of one run |
| `digest_store.py` | `reading/digest_store.py` | The latest digest of each session |
| `brief/models.py` | `brief/stop_brief.py` | The stop brief and its items |
| `brief/shrink.py` | `brief/fit_budget.py` | Shortens older tool items until the brief fits |
| `brief/questions.py` | `brief/open_questions.py` | Reads and checks the open-question file |
| `brief/transcript.py` | stays until E2 | E2 moves it to `transcripts/from_claude_code.py` |
| `interpreter/signatures.py` | `interpreter/propose_stop.py` | The ProposeStop instruction that GEPA rewrites |
| `interpreter/module.py` | `interpreter/interpret_stop.py` | One ProposeStop call |
| `interpreter/shrink.py` | `interpreter/shrink_item.py` | One Shrink call |
| `interpreter/models.py` | `interpreter/steps.py` | The 13 step kinds |
| `interpreter/calls.py` | `interpreter/call_log.py` | One JSON line for each model call |
| `optimise.py` | `optimiser/compile_program.py` | One optimiser run |
| `optimise_report.py` | `optimiser/compare_report.py` | Comparison report and rescore rows |
| `gepa_log.py` | `optimiser/gepa_evidence.py` | The evidence of one GEPA run |
| `gepa_proposer.py` | `optimiser/gepa_proposer.py` | Instruction proposer with its schema guard |
| `proposer_reference.py` | `optimiser/proposer_reference.py` | Reference text for the reflection model |
| `structure_diff.py` | `optimiser/payload_diff.py` | Typed diff of a reference and an output |
| `trainset.py` | `optimiser/train_set.py` | One example for each train stop |
| `valset.py` | `optimiser/val_set.py` | The GEPA validation stops |
| `valset_mix.py` | `optimiser/set_mix.py` | Repository and kind mix of a set |
| `evaluation/runner.py` | `evaluation/score_split.py` | Scores one split |
| `evaluation/judge.py` | `evaluation/judge/grade_payload.py` | Grades a predicted payload |
| `evaluation/judge_check.py` | `evaluation/judge/agreement_bar.py` | `priority judge-check` |
| `evaluation/judge_check_store.py` | `evaluation/judge/agreement_checkpoint.py` | Resume file of judge-check |
| `evaluation/judge_probe.py` | `evaluation/judge/probe_copies.py` | Code-made copies of the closed-field probe |
| `replay/runner.py` | `replay/replay_folder.py` | Last stop of each transcript of a folder |
| `cli.py`, `brief/builder.py`, `brief/redact.py`, `brief/__init__.py`, `interpreter/digest.py`, `interpreter/__init__.py`, `evaluation/{check,compact,demos,eval_report,labels,metric,payload_rules,split}.py`, `replay/{drills,figures,gate,options,store}.py` | unchanged path | Only their imports change |
| `replay/report.py` | `replay/replay_report.py` | The Markdown report of a replay. Renamed in slice 2 attempt 2: the twin-name finding with `shared/structure/report.py` |

`__init__.py` files follow their folder. New: `optimiser/__init__.py`,
`reading/__init__.py`, `evaluation/judge/__init__.py`. The module docstrings
and every `from priority.<old> import` line move with the rename.
`priority-dev/pyproject.toml` changes `pythonpath` to `["src", "tests/support"]`.

#### Test folder map, `priority-dev/tests/`

The 63 `test_*.py` files keep their names. The 12 `*_support.py` files move to
`tests/support/`, where `pythonpath` finds them. `conftest.py` stays in `tests/`.
`SNAPSHOTS` in `brief_support.py` points at `tests/brief/snapshots/`.

| Folder | Test files (by the module under test) |
|---|---|
| `tests/brief/` | `test_brief`, `test_brief_equal_items`, `test_open_question`, `test_run_3_snapshot`, `test_e7_compact_brief`, `snapshots/` (the five `brief-*.txt` and `run-3-stop-2.json`) |
| `tests/interpreter/` | `test_interpret`, `test_interpret_program`, `test_call_usage`, `test_digest`, `test_digest_clip`, `test_digest_current`, `test_digest_retry`, `test_propose_prompt`, `test_model_probe`, `test_model_rate_limit`, `test_notify`, `test_chain_removed` |
| `tests/reading/` | `test_digest_link`, `test_e7_digest_report` (digest store and the link to the next brief) |
| `tests/cli/` | `test_interpret_cli`, `test_run_folder` (the root modules of `src/priority`) |
| `tests/evaluation/` | `test_eval_ambiguous`, `test_eval_call_identity`, `test_eval_cli`, `test_eval_idshapes`, `test_eval_judge_errors`, `test_eval_split_all`, `test_eval_threads`, `test_fixtures_check`, `test_fixtures_labels`, `test_fixtures_split`, `test_manifest_parts`, `test_metric_unpinned` |
| `tests/evaluation/judge/` | `test_judge_check`, `test_judge_check_identity`, `test_judge_check_progress`, `test_judge_check_rules`, `test_judge_model`, `test_judge_payload`, `test_judge_skip`, `test_judge_usage`, `test_judge_reference_flow` |
| `tests/optimiser/` | `test_optimise`, `test_optimise_judge_failure`, `test_optimise_judge_failure_threads`, `test_optimise_targeted`, `test_propose_demos`, `test_propose_eval`, `test_propose_metric`, `test_e7_general_rules`, `test_e7_reflection_evidence`, `test_e7_reflection_model`, `test_e7_run_evidence`, `test_e8_proposer`, `test_e8_reflection_stop`, `test_e8_structure_diff`, `test_valset_variety`, `test_meta_reflection`, `test_judge_optimise_rows` |
| `tests/replay/` | `test_replay`, `test_replay_adapter`, `test_replay_drills`, `test_replay_gate` |
| `tests/install/` | `test_install_priority_settings` (moved from `tests/` of the repo; new key) |
| `tests/support/` | `brief_support`, `digest_support`, `eval_support`, `fixtures_support`, `interpret_support`, `judge_check_progress_support`, `judge_check_support`, `judge_ref_support`, `optimise_support`, `probe_support`, `propose_support`, `replay_support` |

The 63 files are 12 + 2 + 5 + 12 + 9 + 17 + 4 + 2 = 63 (without the moved install test).
No folder holds more than 20 files.

#### Plugin and repo files (E0)

| Path | Action | Rationale |
|---|---|---|
| `plugins/cobuilder-priority/` → `priority-dev/hosts/claude-code/` | move whole folder (`hooks/`, `tests/`, `types/`, `.claude-plugin/`, `README.md`, `tsconfig.json`) | The plugin ships with priority-dev |
| `plugins/cobuilder-priority/shared` | delete | Unused symlink |
| `priority-dev/.claude-plugin/marketplace.json` | new | The priority-dev marketplace; entry `cobuilder-priority`, `source: ./hosts/claude-code` |
| `.claude-plugin/marketplace.json` | modify | Drop the `cobuilder-priority` entry |
| `plugins/cobuilder-full-lifecycle/scripts/priority_settings.py` → `priority-dev/hosts/claude-code/scripts/priority_settings.py` | move; key becomes `cobuilder-priority@priority-dev` | The Claude Code plugin owns its settings step |
| `priority-dev/hosts/claude-code/commands/install.md` | new | `/cobuilder-priority:install`: one `Skill` or script call |
| `plugins/cobuilder-full-lifecycle/skills/cobuilder-setup/SKILL.md` | modify | Drop the reader settings step; name the new command |
| `tests/test_plugin_manifests.py` | modify | Drop `cobuilder-priority` from `PLUGINS_ALLOWED_HOOKS` and its hooks test |
| `tests/test_install_priority_settings.py` → `priority-dev/tests/install/test_install_priority_settings.py` | move; `SCRIPT`, `SKILL`, `KEY` change | Test lives with the script |
| `CLAUDE.md`, `README.md`, ADR-0016, ADR-0051 | modify | Drop the plugin from the cobuilder-plugin list; name the priority-dev marketplace |
| `docs/architecture/contexts/cobuilder-priority/boundary.yaml` (and `canvas.md`) | modify | `path` becomes `priority-dev/hosts/claude-code`; every module path moves |
| `docs/architecture/contexts/priority-dev/boundary.yaml` (and `canvas.md`) | modify | `path` becomes `priority-dev/src`; add the new folders |
| `docs/architecture/contexts/shared/boundary.yaml` (and `canvas.md`) | check, modify if it names the plugin path | A grep names `cobuilder-priority` there |
| `DDD-VOCABULARY.md` | check | Plugin count (six) drops to five; grep for the old number |

### E1 — Host probe (slices 3, 4)

| Path | Rationale |
|---|---|
| `priority-dev/probes/host-probe/package.json` | Pi package manifest: `pi.extensions: ["./index.ts"]` |
| `priority-dev/probes/host-probe/index.ts` | Registers stop events, an overlay, a key, an `AskUserQuestion` tool; holds a question call on demand |
| `priority-dev/probes/host-probe/probe_log.ts` | Appends one line to `probe.jsonl` for each event |
| `priority-dev/probes/host-probe/tests/probe_log.test.ts`, `tests/events.test.ts` | Lines and the hold, with a fake `pi` |
| `priority-dev/probes/host-probe/probe-record.md` | The answers, quoting `probe.jsonl` lines |
| `priority-dev/package.json` | npm workspaces `core`, `hosts/pi`, `probes/host-probe`, and `orchestrator` (from E10); script `test` |

### E2 — Priority transcript (slices 5, 6)

| Path | Action | Rationale |
|---|---|---|
| `src/priority/transcripts/__init__.py` | new | `read_transcript(path) -> PriorityTranscript`: dialect, adapter, writer |
| `src/priority/transcripts/host_transcript_dialect.py` | new | Names the dialect from the session header (after leading `title` lines); names the host |
| `src/priority/transcripts/priority_dev_transcript_writer.py` | new | Builds the priority transcript from records |
| `src/priority/transcripts/from_claude_code.py` | move from `brief/transcript.py` | Reads a Claude Code session into records; drops `priority read` calls |
| `src/priority/transcripts/from_pi.py` | new | Reads the active branch of a Pi or OMP session; drops `priority_read` calls |
| `src/priority/brief/find_stop.py` | new (added to the layout) | Takes `find_stops`, `find_ask`, `collect_after_stop`, `is_bare_continue`, `classify` out of `transcript.py` so `builder.py` stays under 200 lines |
| `src/priority/brief/builder.py` | modify | Takes a `PriorityTranscript` |
| `src/priority/reading/digest_store.py` | modify | Keys on the session id |
| `src/priority/cli.py` | modify | `brief`, `interpret`, `digest` call `read_transcript` |
| `src/priority/evaluation/score_split.py`, `src/priority/replay/replay_folder.py`, `src/priority/optimiser/*` (every `build_brief` caller) | modify | Migrate to the new `build_brief` signature |
| `priority-dev/fixtures/made-up/pi/*.jsonl`, `omp/*.jsonl` | new | Small made-up Pi and OMP sessions: branch, compaction, `priority_read` call |
| `tests/transcripts/test_host_transcript_dialect.py`, `test_from_claude_code.py`, `test_from_pi.py`, `test_priority_dev_transcript_writer.py` | new | One file per module |
| `tests/transcripts/test_brief_hashes.py`, `snapshots/brief-hashes-56.json` | new | The byte check: sha256 of each of the 56 briefs, taken at the end of E0 |
| `tests/brief/test_pi_brief.py`, `test_read_call_dropped.py` | new | Slice 6 end state |
| `tests/reading/test_digest_store_session_id.py` | new | The key |

### E3 — priority read (slice 7)

| Path | Action | Rationale |
|---|---|---|
| `src/priority/reading/read_session.py` | new | One parse, the two briefs, the two model modules, one Reading |
| `src/priority/cli.py` | modify | Add `read` |
| `tests/reading/test_read_session.py` | new | Order of calls, shrink rule, abstain |
| `tests/cli/test_read_cli.py` | new | Arguments, exit codes, no dialect flag |

### E4 — Program score (slices 8, 9)

| Path | Action | Rationale |
|---|---|---|
| `priority-dev/program-scores.json` | new | Score of each program on each dialect |
| `src/priority/reading/program_scores.py` | new | `score_holds` and `program_hash` |
| `src/priority/reading/read_session.py` | modify | Sets `score_holds` |
| `priority-dev/fixtures/real/pi-labels.json` | new, Git-ignored with `fixtures/real/` | Labelled Pi and OMP stops |
| `priority-dev/reports/pi-score-report.md` | new | D1 score on Pi and the interval of the difference from 0.654 |
| `tests/reading/test_program_scores.py` | new | The `score_holds` table |

### E5 — Priority core (slices 10, 11)

| Path | Action | Rationale |
|---|---|---|
| `priority-dev/core/package.json`, `tsconfig.json` | new | Workspace; no host engine in its dependencies |
| `priority-dev/core/cards_generation/reading.ts` | new, from `types/index.d.ts` | `Reading`, `Mark`, `Act`, `Question`, `HeldQuestion`, `Host`, `Dialect` |
| `priority-dev/core/cards_generation/plain_names.ts` | from `hooks/names.ts` | Plain names of status, priority, abstain, step |
| `priority-dev/core/cards_generation/answer_labels.ts` | from `hooks/labels.ts` | Answer labels of the agent message |
| `priority-dev/core/cards_generation/draft_text.ts` | from `hooks/draft.ts` | The draft of the selected steps |
| `priority-dev/core/cards_generation/card_view.ts` | new, from the data logic of `card.tsx`, `keys.tsx`, `band.tsx` | The card view model |
| `priority-dev/core/cards_generation/act_state.ts` | new, from `hooks/act.ts` | Pure selection and mark changes |
| `priority-dev/core/queue_reader/reader_queue.ts` | from `hooks/reader.ts` | One reading at a time, newest waiting stop |
| `priority-dev/core/queue_reader/pending_record.ts` | from `hooks/pending.ts` | Pending record in the store port |
| `priority-dev/core/queue_reader/priority_process.ts` | from `hooks/cli.ts` | Runs `uv run priority ...` through the process port |
| `priority-dev/core/host_ports.ts` | new | `ProcessPort`, `StorePort`, `ClockPort` |
| `priority-dev/core/golden_readings/*.json` | new | Golden readings, one file each: turn end, abstain, notify-only, question, failed, score unproven, no digest |
| `priority-dev/core/golden_readings/load_golden.ts` | new | Reads every golden file for the host tests |
| `priority-dev/core/cards_generation/*.test.ts`, `queue_reader/*.test.ts` | new | Core tests, beside their module |
| `priority-dev/hosts/claude-code/core` | new symlink to `../../core` | Install cache stores real files |
| `hosts/claude-code/hooks/{draft,labels,names}.ts` | become one-line re-exports of `../core/...` | 25 tests import these paths and must stay unchanged |
| `hosts/claude-code/hooks/{act,reader,card,keys,band,answers,ask,pane,question,register}.ts(x)` | modify | Call the core; keep every behaviour |
| `hosts/claude-code/hooks/{pending,cli}.ts` | delete | Moved to core |
| `hosts/claude-code/hooks/engine_ports.ts` | new | Turns `$.process`, `$.store`, `$.clock` into the three ports |
| `hosts/claude-code/tests/golden.test.ts` | new (the only new plugin test file) | Reads `core/golden_readings` |
| `hosts/claude-code/types/index.d.ts` | modify | Re-exports the Reading types from the core; keeps the `PluginState` entry |
| `docs/architecture/contexts/cobuilder-priority/boundary.yaml` | modify | Add the `core` and `hosts` modules, and the rule that a host may import the core |

### E6 — Pi reader (slices 12, 13, 14)

| Path | Rationale |
|---|---|
| `priority-dev/hosts/pi/package.json` | `pi.extensions`, peer dependencies `"*"` |
| `priority-dev/hosts/pi/core` | symlink to `../../core` |
| `priority-dev/hosts/pi/index.ts` | The package entry: registers every handler |
| `priority-dev/hosts/pi/engine_ports.ts` | `pi.exec`, session entries, and timers as the three ports |
| `priority-dev/hosts/pi/reader_settings.ts` | Reads `~/.config/cobuilder-priority/settings.json` |
| `priority-dev/hosts/pi/stop_reading.ts` | Stop handler: switch, dedupe by session id plus leaf id, enqueue |
| `priority-dev/hosts/pi/reader_pane.ts` | The pane component and its keys; the fallback widget |
| `priority-dev/hosts/pi/reader_status.ts` | Status line, notify steps, toast |
| `priority-dev/hosts/pi/session_marks.ts` | Readings and marks as `priority.reading` and `priority.mark` entries |
| `priority-dev/hosts/pi/send_draft.ts` | Send and edit of the draft |
| `priority-dev/hosts/pi/priority_read_tool.ts` | The `priority_read` tool |
| `priority-dev/hosts/pi/tests/{stop_reading,reader_pane,send_draft,session_marks,priority_read_tool,golden}.test.ts`, `tests/fake_pi.ts` | Host tests with a fake `pi` and the golden readings |
| `docs/architecture/contexts/cobuilder-priority/boundary.yaml` | Add the `pi` modules |

### E7 — Questions (slices 15, 16)

| Path | Rationale |
|---|---|
| `priority-dev/hosts/pi/question_hold.ts` | The `AskUserQuestion` tool of the package, and the OMP `ask` hold when probe E1 allows it |
| `priority-dev/hosts/pi/question_file.ts` | `questions[]` to the open-question file; HTML-only call gets none |
| `priority-dev/hosts/pi/tests/question_hold.test.ts`, `tests/question_file.test.ts` | Hold, answer, host-dialog fallback, the probe branch |
| `priority-dev/hosts/pi/index.ts` | Modify: register the tool and the hook |

### E8 — Orchestrator probe (slice 17, planned)

| Path | Rationale |
|---|---|
| `priority-dev/probes/orchestrator-probe/` (`package.json`, `index.ts`, `probe-record.md`) | Container child that runs the Pi package; names one route from a live run |

### E9 — Policy (slice 18, planned)

| Path | Rationale |
|---|---|
| `priority-dev/core/policy_execution/evaluate.ts` | `evaluate(action, state)` |
| `priority-dev/core/policy_execution/policy_file.ts` | Loads and hashes `priority-policy.json` |
| `priority-dev/core/policy_execution/priority-policy.json` | Starting rules from `schemas.md` section 4 |
| `priority-dev/core/policy_execution/evaluate.test.ts`, `policy_file.test.ts` | Table tests over `core/golden_readings` |

### E10 — Orchestrator (slices 19, 20, planned)

| Path | Rationale |
|---|---|
| `priority-dev/orchestrator/package.json`, `tsconfig.json`, test runner config | The `orchestrator` workspace, so `npm test --workspace orchestrator` runs |
| `priority-dev/orchestrator/orchestrator_object.ts` | The Durable Object: takes `child.reading`, calls the advisor, `evaluate`, then the notifier or the actuator |
| `priority-dev/orchestrator/messages.ts` | The three message types |
| `priority-dev/orchestrator/child_hook.ts` | Sends `child.reading` and `child.question` |
| `priority-dev/orchestrator/advisor.ts` | Proposes an action from a Reading |
| `priority-dev/orchestrator/actuator.ts` | Authorization record, second `evaluate`, send |
| `priority-dev/orchestrator/authorization_record.ts` | The record and the draft hash check |
| `priority-dev/orchestrator/notifiers.ts` | Attention item and the channel |
| `priority-dev/orchestrator/tests/*.test.ts` | One file per module above |
| `docs/architecture/contexts/priority-dev/boundary.yaml` | Add the `orchestrator` module |

## Types & signatures

### Python (priority-dev)

```python
# transcripts/priority_dev_transcript_writer.py
Dialect = Literal["claude-code", "pi"]

@dataclass(frozen=True)
class HumanRecord:   text: str
class ClientRecord:  text: str                       # a synthetic client error after a stop
class SummaryRecord: text: str                       # a Pi/OMP compaction or branch summary; never a client error
class AgentRecord:   mid: str; blocks: tuple[dict, ...]    # text or tool_use blocks
class ToolResultsRecord: results: dict[str, tuple[str, bool]]   # id -> (content, is_error)
TranscriptRecord = HumanRecord | ClientRecord | SummaryRecord | AgentRecord | ToolResultsRecord

@dataclass(frozen=True)
class PriorityTranscript:
    dialect: Dialect
    session_id: str          # claude-code: file stem. pi: header id
    leaf_id: str | None      # pi: leaf of the active branch
    records: tuple[TranscriptRecord, ...]

def write(dialect: Dialect, session_id: str, leaf_id: str | None,
          records: Iterable[TranscriptRecord]) -> PriorityTranscript: ...   # in memory, no file

# transcripts/host_transcript_dialect.py
class SessionFileError(ValueError): ...              # empty, not JSONL, or no records
def host_transcript_dialect(path: Path) -> Dialect: ...   # skip leading type == "title" lines; then type == "session" -> "pi", else "claude-code"
def host_name(path: Path, dialect: Dialect) -> Literal["claude-code", "pi", "omp"]: ...

# transcripts/from_claude_code.py and from_pi.py
class Branch(NamedTuple): session_id: str; leaf_id: str | None; items: list[TranscriptRecord]
def records(path: Path) -> Branch: ...

# transcripts/__init__.py
def read_transcript(path: Path) -> PriorityTranscript: ...

# brief/builder.py  (was: transcript: Path)
def build_brief(transcript: PriorityTranscript, stop: int | None = None, previous: Any = None, *,
                shrink_lm: Any = None, log_dir: Path | str | None = None,
                digest_label: str = "PREVIOUS RUN",
                open_questions: list[dict[str, Any]] | None = None) -> StopBrief | Abstain: ...

# reading/digest_store.py: same three functions; session_id is the transcript's session id.

# reading/read_session.py
def read_session(session_file: Path, program: Path | None, log_dir: Path | None,
                 open_question: Path | None, stop: int | None) -> dict[str, Any]: ...
# Reading dict, the JSON that `priority read` prints:
#   host, dialect, score_holds, session_id, leaf_id, stop_kind: "turn_end"|"question",
#   brief: "digest-current"|"digest-previous"|"no-digest",
#   digest: RunDigest | None, digest_abstain: Abstain | None,
#   status, needs_human, priority, steps, abstain     (the fields of `priority interpret`)

# reading/program_scores.py
SCORES_PATH: Path           # priority-dev/program-scores.json
MIN_SESSIONS = 5
def program_hash(program: Path | None) -> str | None: ...      # sha256 of the file bytes
def score_holds(program_hash: str | None, dialect: Dialect, scores_path: Path = SCORES_PATH) -> bool: ...
```

`program-scores.json`:

```json
{ "version": 1, "baseline": 0.654,
  "programs": { "<sha256 of D1>": { "name": "D1", "dialects": {
      "claude-code": { "baseline": true, "sessions": 24, "stops": 56, "score": 0.654 },
      "pi": { "baseline": false, "sessions": 6, "stops": 40, "score": 0.61,
              "diff_interval": [-0.12, 0.03] } } } } }
```

`score_holds` rule: no entry, or a `None` hash, gives `False`. `baseline: true`
gives `True`. Fewer than `MIN_SESSIONS` sessions, or no `diff_interval`, gives
`False`. Otherwise it gives `diff_interval[1] >= 0`.

CLI: `priority read SESSION_FILE [--program FILE] [--log-dir DIR] [--open-question FILE] [--stop N]`.
Exit 0 on a reading or an abstain; exit 1 with one stderr line before any model
call for a missing file, a bad session file, a bad program, or a bad question file.
`brief`, `digest`, and `interpret` keep their flags.

### TypeScript core (`priority-dev/core`)

```ts
// cards_generation/reading.ts: Reading of types/index.d.ts, plus three fields
export type Host = 'claude-code' | 'pi' | 'omp'
export type Dialect = 'claude-code' | 'pi'
export type Reading = ExistingReading & { host?: Host; dialect?: Dialect; score_holds?: boolean }  // optional: older stored readings lack them; the pane draws `score unproven` only when score_holds === false
export type Step = Record<string, any>

// cards_generation/draft_text.ts (as draft.ts today)
export function canSend(step: Step): boolean
export function visibleNo(steps: Step[], i: number): number
export function draftOf(steps: Step[], selected: number[], picks: Picks, other: Others): { text: string; steps: number[] }

// cards_generation/plain_names.ts, answer_labels.ts (as names.ts, labels.ts today)
export function statusName(raw: string): string   // priorityName, abstainName, briefName, stepName(step)
export function answersOf(text: string): { labels: string[]; agentSummary?: string }

// cards_generation/act_state.ts: pure form of act.ts
export type ActChange =
  | { kind: 'toggle-step'; i: number } | { kind: 'pick'; key: string; label: string; multi: boolean }
  | { kind: 'answer'; key: string; text: string } | { kind: 'toggle-summary' } | { kind: 'open'; n: number | null }
export function actAfter(act: Act, change: ActChange): Act
export function markAfter(mark: Mark | undefined, change: Partial<Mark>, at: string): Mark

// cards_generation/card_view.ts
export type CardView = {
  n: number; at: string; state: 'running' | 'done' | 'failed'
  head: { status: string; priority: string; scoreTag: 'score unproven' | null; abstain: string | null }
  digest: { ran: string; result: string; openItems: string[] } | null
  steps: { no: number | null; kind: string; text: string; selected: boolean; sendable: boolean }[]
  draft: { text: string; steps: number[] } | null
  keys: { key: string; label: string; enabled: boolean }[]
}
export function cardView(r: Reading, act: Act, mark: Mark | undefined, live: boolean): CardView

// host_ports.ts
export type ProcessPort = { run(argv: string[], o: { cwd: string; env?: Record<string, string>; timeoutMs: number }): Promise<{ exitCode: number; stdout: string; stderr: string }> }
export type StorePort = { get(key: string): Promise<unknown>; set(key: string, value: unknown): Promise<void>; delete(key: string): Promise<void>; keys(): Promise<string[]> }
export type ClockPort = { now(): number; every(ms: number, fn: () => void): { cancel(): void } }
export type Ports = { process: ProcessPort; store: StorePort; clock: ClockPort }

// queue_reader/priority_process.ts
export type ReaderSettings = { priority_dev_dir: string; program?: string; timeout_seconds: number; llm_api_key?: string }
export function runPriority(process: ProcessPort, settings: ReaderSettings, args: string[]): Promise<unknown>

// queue_reader/pending_record.ts (as pending.ts, over StorePort)
export type PendingStop = { sessionId: string; at: string; repo: string }
export function markPending(store: StorePort, stop: PendingStop): Promise<void>   // clearPending, listPending
export function lostReadings(store: StorePort, settings: ReaderSettings, on: boolean, sessionId: string): Promise<Omit<Reading, 'n'>[]>   // this session only (slice 11)

// queue_reader/reader_queue.ts
export type QuestionJob = { toolUseId: string; questions: Question[]; file: string }
export type StopJob = { sessionId: string; leafId?: string; transcript: string; repo: string; at: string; lastMessage: string; question?: QuestionJob }
export type ReadStop = (job: StopJob, ports: Ports, settings: ReaderSettings) => Promise<Omit<Reading, 'n'>>
export type QueueEvent = { kind: 'running' | 'saved' | 'dropped' | 'skipped'; sessionId: string; reading?: Reading }   // a failed read is 'saved' with state 'failed' (slice 11, epic E5 signatures)
export type ReaderQueue = { enqueue(job: StopJob): Promise<void>; isBusy(): boolean; isQuestionBusy(): boolean }
export function createReaderQueue(d: { ports: Ports; settings: ReaderSettings; readStop: ReadStop; isOn(): Promise<boolean>; onEvent(e: QueueEvent): void }): ReaderQueue
export const readWithOneCommand: ReadStop    // `priority read`; the Pi package uses it
// The Claude Code plugin keeps its own two-command ReadStop (digest, interpret) in E5.

// policy_execution/evaluate.ts (E9)
export type ActionKind = 'continue' | 'continue_until' | 'reply' | 'approve_permission' | 'deny_permission' | 'pick_option' | 'approve_gate' | 'send_feedback' | 'interrupt' | 'ask_human' | 'snooze' | 'dismiss' | 'notify'
export type Action = { kind: ActionKind; payload: unknown; author: 'orchestrator' | 'human' }
export type State = { newest: { reading: Reading; readingHash: string } | null; readingHash: string }
export type Verdict = 'ALLOW' | 'DENY' | 'ASK'
export type Decision = { verdict: Verdict; rule_id: string; policy_hash: string; action_hash: string; state_digest: string }
export type Policy = { version: 1; rules: { id: string; kinds: ActionKind[]; when?: Record<string, unknown>; verdict: Verdict }[] }
export function evaluate(action: Action, state: State, policy?: Policy): Decision
```

### Pi package (`priority-dev/hosts/pi/index.ts`)

Names of the host API are predictions from ADR-0053; probe E1 confirms them.

```ts
export default function priorityReader(pi: ExtensionAPI): void
// registers:
//   pi.on('agent_settled', onStop)        // Pi
//   pi.on('session_stop', onStop)         // OMP, main session only; returns nothing
//   pi.on('session_start', restore)       // rebuilds readings and marks from entries
//   pi.registerCommand('priority-on' | 'priority-off' | 'priority-pane', ...)
//   pi.registerShortcut('alt+p', focusPane)
//   pi.registerTool(priorityReadTool)
//   pi.registerTool(askUserQuestionTool)  // Pi; OMP: pi.on('tool_call', holdAsk) when E1 allows
// stop_reading.ts
export function onStop(ctx: ExtensionContext): Promise<void>     // dedupe key: session id + leaf id
// priority_read_tool.ts
export type PriorityReadParams = { session_file?: string; open_question?: Question[] }
export type PriorityReadResult = { content: [{ type: 'text'; text: string }]; details: Reading }
// session_marks.ts
export function saveReading(pi: ExtensionAPI, r: Reading): void     // pi.appendEntry('priority.reading', r)
export function saveMark(pi: ExtensionAPI, sessionId: string, n: number, m: Mark): void
```

### Orchestrator (E10)

```ts
export type ChildReading  = { type: 'child.reading';  childId: string; sessionId: string; leafId: string; reading: Reading; readingHash: string }
export type ChildQuestion = { type: 'child.question'; childId: string; taskId: string; signalKey: string; questions: Question[]; readingHash: string }
export type OrchestratorAnswer = { type: 'orchestrator.answer'; via: 'submit' | 'signal'; text?: string; taskId?: string; signalKey?: string; value?: unknown; operationId: string }
export type AuthorizationRecord = { readingHash: string; stepIds: number[]; draftHash: string; action_hash: string; state_digest: string; actor: string; rule_id: string; policy_hash: string; at: string }
export function authorize(action: Action, d: Decision, draft: string, reading: Reading, actor: string): AuthorizationRecord
export type HarnessPort = { submit(text: string, opts: { whenBusy: 'steer'; operationId: string }): Promise<void>; signal(taskId: string, signalKey: string, value: unknown): Promise<void> }
export type AuthorizationStore = { has(actionHash: string): Promise<boolean>; put(rec: AuthorizationRecord): Promise<void> }
export function actuate(rec: AuthorizationRecord, draft: string, evaluateAgain: () => Decision, harness: HarnessPort, store: AuthorizationStore): Promise<'sent' | 'refused'>  // writes the record first; refuses on a draft hash mismatch, a changed decision, or an action hash already sent
```

## Call stack

**Pi turn end, reader on.**

```
pi 'agent_settled' (OMP 'session_stop') -> stop_reading.onStop(ctx)
  switch off? return                                   # nothing runs
  key = sessionId + leafId; key seen? return           # dedupe, once per turn
  reader_queue.enqueue(StopJob)
    pending_record.markPending(store, stop)            # first
    busy? keep only the newest waiting stop
    readWithOneCommand(job, ports, settings)
      priority_process.runPriority(process, settings, ['read', file, '--program', p, '--log-dir', d])
        uv run priority read ...  (cwd priority_dev_dir, LLM_API_KEY env)
    session_marks.saveReading(pi, reading)             # store port
    pending_record.clearPending
  onEvent -> reader_status (status line, notify steps, toast) ; reader_pane redraw
```

**`priority read`.**

```
cli.main -> read(args) -> reading.read_session.read_session(file, program, log_dir, open_question, stop)
  transcripts.read_transcript(file)
    host_transcript_dialect(file) -> "pi" | "claude-code"
    from_pi.records(file) | from_claude_code.records(file) -> Branch
    priority_dev_transcript_writer.write(...) -> PriorityTranscript
  brief.builder.build_brief(t, stop, previous=load_digest(log_dir, t.session_id), shrink_lm=digest_lm())  # digest brief
      over budget -> brief.fit_budget.shrink_brief -> interpreter.shrink_item.shorten (one call per item)
  interpreter.DigestRun(lm, log_dir)(brief) -> RunDigest | Abstain   # 3 attempts as `priority digest`
  reading.digest_store.save_digest(log_dir, t.session_id, digest)
  brief.builder.build_brief(t, stop, previous=digest, digest_label="CURRENT RUN", shrink_lm=None)  # no shrink
      over budget -> Abstain brief_too_large, no model call
  interpreter.Interpreter(interpreter_lm(), ...).load(program)(brief_text=...)   # ProposeStop
  reading.program_scores.score_holds(program_hash(program), t.dialect)
  print(Reading JSON)
```

**Send of a draft.**

```
reader_pane key 's' -> send_draft.send(pi, ctx, reading, act)
  core cardView(...).draft  <- core draftOf(steps, act.steps, act.picks, act.other)
  pi.sendUserMessage(draft.text)            # key 'e': ctx.ui.setEditorText(draft.text)
  markAfter(mark, { sent: { how, steps, text, at } }, now) -> session_marks.saveMark -> pi.appendEntry('priority.mark')
  actAfter(act, ...) ; pane redraw
```

**Pi question hold.**

```
agent calls AskUserQuestion (package tool) -> question_hold.execute(toolCallId, params)
  reader on? no -> host dialog (ctx.ui.select) as the tool default
  question_file.write(questions) -> open-question file
  show question card in the pane; return a Promise held until Send or decline
  enqueue StopJob { question } -> priority read --open-question file -> Reading with stop_kind "question" fills under the card
  Send -> markAfter(mark, { answers }) ; resolve the Promise with the answers
  hold fails -> ctx.ui custom dialog opens; the reading shows beside it
```

**`priority_read` tool.**

```
agent calls priority_read -> priority_read_tool.execute(id, { session_file?, open_question? })
  file = session_file ?? ctx.sessionManager.getSessionFile()
  runPriority(process, settings, ['read', file, ...])      # no queue, no pane
  return { content: [one-line summary], details: Reading }
next brief of this session: from_pi.records drops the tool call and its result (toolName == "priority_read")
```

**Planned orchestrator path (E10).**

```
child stop hook -> priority read -> child.reading { childId, sessionId, leafId, reading, readingHash }
orchestrator.advisor.propose(reading) -> Action
core.policy.evaluate(action, state) -> Decision        # first DENY, then ASK, then ALLOW; no match ASK
  ASK | DENY -> notifiers.attention(item) -> channel
  ALLOW -> actuator.authorize(...) -> AuthorizationRecord (written first)
    evaluate(action, state') again ; draftHash and action hash checked
    submit(text, { whenBusy: 'steer', operationId: actionHash }) | harness.signal(taskId, Answer, signalKey, value)
```

## Test plan

Rules that RED must honour:

1. No test reaches a live model. `tests/conftest.py` stubs the key; a TypeScript test uses a fake `ProcessPort`. No test needs `priority-dev/.env`.
2. A test with a real `bd` carries the `slow` marker. This program adds none.
3. No test asserts the wording of prose. Assert a value, a count, a hash, a field, or a call order.
4. Claude Code plugin tests run with `claude plugin test priority-dev/hosts/claude-code`. Core and Pi tests run with `npm test --workspaces` in `priority-dev/`. Python tests run with `uv run --project priority-dev pytest priority-dev/tests -q`.
5. A test that needs `fixtures/real/` (Git-ignored) skips when the folder is absent. The slice evidence names the run that had it.
6. Slice evidence stays local (`.cobuilder/rubrics/*/evidence/`).

| Slice | Files | Assertions |
|---|---|---|
| 1 | `tests/test_plugin_manifests.py`, `priority-dev/tests/install/test_install_priority_settings.py`, plugin tests | Marketplace lists `cobuilder-priority` with `source ./hosts/claude-code`; the root marketplace does not; `priority_settings.py` writes `cobuilder-priority@priority-dev`; plugin tests pass |
| 2 | every moved test file | Same collected count after the move (`uv run --project priority-dev pytest priority-dev/tests -q --co -q`, summed over the per-file lines; the last line is one file's count); `from priority import model_settings` in `conftest.py`; saved D1 loads; `priority interpret` prints the same JSON for a stored transcript; the structure record finds no twin name under `priority-dev/src` |
| 3 | `probes/host-probe/tests/*.test.ts` | Each fake event writes one `probe.jsonl` line; the hold resolves on a fake answer |
| 4 | `probe-record.md` | Not a test: a record with quoted lines; the validator reads it |
| 5 | `tests/transcripts/test_brief_hashes.py`, `test_from_claude_code.py`, `test_priority_dev_transcript_writer.py` | The sha256 of each of the 56 briefs equals `brief-hashes-56.json`; a Bash `priority read` call and its result are absent; all `tests/brief/` snapshots pass |
| 6 | `tests/transcripts/test_from_pi.py`, `tests/brief/test_pi_brief.py`, `tests/reading/test_digest_store_session_id.py` | Only the active branch; compaction and branch summary give summary records, never a client error; `priority_read` call and result dropped; two files with the same stem give two digests |
| 7 | `tests/reading/test_read_session.py`, `tests/cli/test_read_cli.py`, `test_host_transcript_dialect.py` | Dialect from the session header (an OMP `title` line first still gives `pi` and host `omp`), no flag; the digest brief gets the shrink model and the interpreter brief gets none; over-budget interpreter brief gives an abstain and no `Interpreter` call; bad file exits 1 before any model call; output holds `host`, `dialect`, `score_holds` |
| 8 | `tests/reading/test_program_scores.py` | `score_holds` table below |
| 9 | `test_program_scores.py`, `reports/pi-score-report.md` | `pi` entry read; a clearly lower score gives `False` and the report states abort gate 3 |
| 10 | `core/cards_generation/*.test.ts`, `hosts/claude-code/tests/golden.test.ts` | Each golden file gives its expected card view and draft in the core and in the plugin; the 25 plugin test files pass unchanged |
| 11 | `core/queue_reader/*.test.ts` | One reading at a time; only the newest waiting stop; the pending record survives a fake reload; the queue calls only the three ports; 25 plugin test files pass unchanged |
| 12 | `hosts/pi/tests/stop_reading.test.ts`, `reader_pane.test.ts` | Switch off: no process call; two events with one key give one reading (dedupe once per turn); status line states; `alt+p` focuses; golden readings give the card view in the pane |
| 13 | `send_draft.test.ts`, `session_marks.test.ts` | `s` sends the draft text; `e` fills the editor; mark records `sent`; marks and readings return after a fake `session_start` on a branch |
| 14 | `priority_read_tool.test.ts`, `test_from_pi.py` | `details` is a Reading; no pane call; the current session file is the default; the next brief omits the call |
| 15 | `question_hold.test.ts`, `question_file.test.ts` | Hold, answer, `stop_kind: question`; a failed hold opens the host dialog |
| 16 | `question_hold.test.ts` | The branch that probe E1 chose; an HTML-only call gets no reading |
| 17 | `probe-record.md` | A record from a live run |
| 18 | `core/policy_execution/evaluate.test.ts` | Table below |
| 19 | `orchestrator/tests/{child_hook,advisor,notifiers}.test.ts` | `child.reading` sent per stop; ASK or DENY opens one attention item |
| 20 | `orchestrator/tests/{actuator,authorization_record}.test.ts` | Record written before send; second `evaluate`; changed draft or repeated action hash sends nothing |
| 21 | `hosts/claude-code/tests/*.test.ts(x)`, `hosts/claude-code/tests/golden.test.ts` | One `priority read` call per stop, with the session file; no `digest` or `interpret` call; the card functions come from the core; the golden readings give the same card and draft, and each Reading carries `host`, `dialect`, and `score_holds` |

`score_holds` table (`test_program_scores.py`): D1 and `claude-code` → `True`; D1 and `pi` before E4 → `False`; another program hash → `False`; `None` hash → `False`; 4 sessions with an interval → `False`; 5 sessions, interval `[-0.12, 0.03]` → `True`; 5 sessions, interval `[-0.2, -0.01]` → `False`; missing `program-scores.json` entry for the dialect → `False`.

`evaluate` table: `continue` with a holding Reading → ALLOW; `reply` → ASK; DENY rule beats an ALLOW rule; ASK beats ALLOW; no matching rule → ASK; a rule that throws → DENY with its rule id; for an action that reaches the child: `stop_kind: question` → ASK, `score_holds: false` → ASK, `needs_human: true` → ASK, an abstain → ASK, not the newest Reading → ASK; `ask_human` with `score_holds: false` → ALLOW (it reaches only the person); same input twice gives the same `action_hash`, `policy_hash`, and `state_digest`.

## Least confident decisions

1. **The Pi and OMP stop events and the pane (probe E1).** Pi `agent_settled` and OMP `session_stop` may fire more than once per turn, or OMP may not draw the overlay. Settles it: slice 4 `probe-record.md`, lines of `probe.jsonl` from a live run. Fallback: the widget pane (`setWidget` and `select`).
2. **The OMP session header line.** A real OMP file starts with a `type: "title"` line, and the `session` line comes second (checked on a local `~/.omp` session file, 2026-11-29). `host_transcript_dialect` skips leading `title` lines, and `host_name` gives `omp` when a `title` line leads. Settles it: the OMP head quoted in the E1 record.
3. **A pi-tui-free overlay.** The pane uses `ctx.ui.custom` with an overlay and plain line output, not `pi-tui` components, so one component runs in both hosts. If OMP's `ui.custom` needs `pi-tui` types, `reader_pane.ts` takes a second renderer over the same `CardView`. Settles it: E1 overlay probe and one E6 pane test in OMP.
4. **npm workspace and the core in the install cache.** Settled in slice 10 (epic-E5 Risk 1): a host does not follow a symlink that leaves its folder, so `hosts/claude-code/core` and `hosts/pi/core` are committed real-file copies written by `npm run sync-core`, and a core test catches drift.
5. **The Pi session entry API for marks.** `pi.appendEntry` and the rebuild at `session_start` are predictions. A mark may need a custom entry type that branch summaries drop. Settles it: slice 13 reload test on a branched session in Pi and OMP.
6. **E4 sample size.** Five sessions is the minimum for an interval, but five sessions may give an interval too wide to ever reach a verdict, so `score_holds` stays `false` for Pi. Settles it: slice 9 labels at least 5 sessions and 30 stops, and the report prints the interval width. The engineer decides whether to label more.
7. **The Claude Code plugin moves to one command (slice 21).** Its 25 test files pin `digest` then `interpret` calls and the three import paths `hooks/{draft,labels,names}`. Slice 21 moves each stop to the core's `readWithOneCommand`, deletes the two-command `ReadStop` and the three one-line re-export files, and changes the test imports and the process-call counts on purpose. What a person sees stays the same. Settles it: slice 21, with `claude plugin test priority-dev/hosts/claude-code` passing on the same test count.
8. **`brief/find_stop.py`.** After `transcript.py` moves to `from_claude_code.py`, the stop-finding functions need a home, and `builder.py` has 182 lines. The layout in `02-architecture.md` now holds the file. Settles it: the engineer's final review.
9. **The 56-brief byte check needs `fixtures/real/`.** It is Git-ignored, so the hashes file proves the check only on a machine that has the folder. Settles it: slice 5 evidence records the run on that machine, and the test skips elsewhere.
10. **Host API names.** `ExtensionAPI`, `registerTool`, `registerShortcut`, `appendEntry`, and `sendUserMessage` come from the design record, not from a run. Settles it: the E1 probe compiles against the Pi 1.6 and OMP 19.1 types.
