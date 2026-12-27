---
title: "Bounded Context Canvas — priority-dev"
status: draft
type: architecture
id: BCC-PRIORITY-DEV-001
last_verified: 2026-12-22
owner: bjoerns
related:
  - ../../standard.md
  - "docs/architecture/contexts/priority-dev/boundary.yaml"
---

# Bounded Context Canvas — priority-dev

> Documents `priority-dev/` to the [Architecture Documentation Standard](../../standard.md). Grounded in code as of 2026-12-22 (commit `d66af6f1`, branch `design/priority-dev-board`): AST import graph of `src/priority`, grep of path strings, and the import lines of `team_lead_extension` and `probes/board_seat`. Checked again for epic E3 at commit `76134ecf`: `team_lead_extension` and `probes/board_seat`.

## 1. Name & purpose

**priority.dev** (`priority-dev`). It turns one coding session into a stop brief, then scores, optimises, and replays the interpreter that writes it. It reads transcripts and labels. It does not touch the plugin marketplace, the bundle, or `shared/`.

## 2. Strategic classification

- **Support domain.** It supports the design work of the family. It does not decide a design.
- **Model trait:** a Python package with one console script, `priority`. The package has 60 Python files (9 of them `__init__.py`) and 5444 lines.
- **Also in this context:** `team_lead_extension/priority-board.ts` (the Pi tool `board` of a team lead, copied alone, with no imports; the Durable host installs it, it registers the tool only in mode rpc, and it blocks an Agent call with `inherit_context`), `probes/` (spikes; `probes/board_seat` imports `hosts/durable` and Board 0.13), `scenarios/`, `tools/`, and `tests/`. `hosts/` belongs to `cobuilder-priority`, and `core/` to `priority-core`.

## 3. Ubiquitous language

| Term | Meaning inside this context |
|------|-----------------------------|
| [**Stop brief**](../../../../DDD-VOCABULARY.md#stop-brief) | The summary of one coding turn, built by `priority.brief`. |
| [**Interpreter**](../../../../DDD-VOCABULARY.md#interpreter) | The dspy module that turns a stop brief into a reading. |
| [**Label**](../../../../DDD-VOCABULARY.md#label) | The reference answer that `evaluation` scores against. |
| [**Optimiser run**](../../../../DDD-VOCABULARY.md#optimiser-run) | One GEPA search, run by `priority.optimiser.compile_program`. |

## 4. Inbound and outbound

- **Inbound.** No Python import from outside `priority-dev/`. The `priority` command is the only entry point of the package for the hosts. `priority-dev/hosts/claude-code` (hooks `engine_ports.ts`, `reader.ts`, `ask.ts`, and the core's `priority_process.ts`) starts `uv run priority ...` as a process in the folder that its `priority_dev_dir` option names, and parses stdout as JSON. `hosts/pi` and `hosts/durable` run `priority read` the same way. Integration pattern: Open Host Service, with each host as a downstream client. The Durable host also reads `scenarios/`, and loads `probes/remote_coding` and `probes/route_choice`, and reads `team_lead_extension/priority-board.ts` as text.
- **Outbound.** Third-party packages only: `dspy==3.4.1`, plus `litellm` and `pydantic` through dspy. No plugin, no `shared/` path.

## 5. Boundary facts (checked in code)

- **Plugin path references.** A grep of `src`, `tools`, `probes`, `scenarios`, and `team_lead_extension` finds no `plugins/` or `shared/` path. Only `tests/install/test_install_priority_settings.py` names plugin files.
- **Violation: `.env` is read at import.** `model_settings.py` reads the file at each call, and `interpreter/digest.py` and `interpreter/interpret_stop.py` call `model_settings.model()` at module level. `cli.py` imports the interpreter through `reading.digest_store`, so each command reads `.env` at import when the variables are not set. `boundary.yaml` forbids this read.
- **Fixtures.** `cli.py` defaults `--labels` to `fixtures/real`. The context never reads that folder in this review.
- **Leaves.** `call_log_folder`, `brief/stop_brief`, `brief/redact`, `brief/open_questions`, `interpreter/steps`, `evaluation/labels`, `evaluation/split`, `evaluation/payload_rules`, `evaluation/judge/probe_copies`, `evaluation/judge/agreement_checkpoint`, `replay/store`, `replay/figures`, `replay/options` import no other priority module.
- **Layer order.** `transcripts` imports only its own files. `brief` imports `transcripts` and `interpreter` (`brief/fit_budget.py` takes `CallRecorder`, `Abstain`, and `shorten`). `interpreter` never imports `brief`. `evaluation` imports `brief`, `interpreter`, `transcripts`, and `model_settings`. The optimiser modules import `evaluation`, `brief`, `interpreter`, `transcripts`, `model_settings`, and `call_log_folder`. `replay` imports `brief`, `interpreter`, `transcripts`, and `reading/digest_store`. `reading/read_session` imports `brief`, `interpreter`, and `transcripts`. `reading/digest_store` imports `interpreter`. No cycle was found.
- **Config readers.** `interpreter/interpret_stop.py`, `interpreter/digest.py`, `evaluation/judge/grade_payload.py`, `optimiser/gepa_evidence.py`, `optimiser/compile_program.py`, and `optimiser/compare_report.py` import `model_settings`. `brief` and `replay` do not.
- **Eager and lazy imports.** `cli.py` imports `brief`, `brief.open_questions`, `reading.digest_store` (so `interpreter` and dspy), `replay.options`, and `optimiser.val_set` at module level. It imports `interpreter`, `evaluation`, `optimiser.compile_program`, and `replay.replay_folder` inside each command.

## 5a. Transcript input contract

`priority/transcripts` is the only reader of session files. It reads the `claude-code` dialect (`from_claude_code.py`) and the `pi` dialect of Pi and OMP (`from_pi.py`, the active branch) into one priority transcript. `host_transcript_dialect.py` names the dialect. The rules below are those of the `claude-code` dialect.

- **File.** One JSON object per line. A blank line or a line that is not JSON is skipped. The session id is the file stem, and it keys the stored digest. A `pi` file takes the id of its `session` line.
- **Record filter.** `read_records` keeps `type` `user` and `assistant`. It drops a record with `isSidechain` or `isMeta` set to true, and every other `type`. A `Bash` call of `priority read` and its result are dropped too.
- **User record.** `message.content` is a string (a human line), or a list of blocks. A list with any `text` block is a human line (the text blocks joined). A list with only `tool_result` blocks is a tool result. A `tool_result` block has `tool_use_id`, `content` (a string, or a list of `{text}` parts), and an optional `is_error`.
- **Assistant record.** `message.content` is a list of blocks (`text`, `tool_use` with `id`, `name`, `input`), or a string. `message.id` (else `uuid`) groups the blocks of one message, and a block that repeats inside one id is dropped. `message.model` of `<synthetic>`, or `isApiErrorMessage`, makes a client line, not an agent message.
- **Stops.** A stop is the last agent message between two human or client lines. `find_ask` takes the last human line before it that is not a bare `continue`.
- **Redaction.** `brief/redact.py` redacts the text of the ask and the after-stop lines.

## 5b. CLI contract

The `priority` command is the contract that the hosts under `priority-dev/hosts` use. Output is JSON on stdout, and the command exits 0 on success, including an Abstain.

| Command | Input | Output |
|---------|-------|--------|
| `priority digest <transcript> [--stop N] [--log-dir DIR]` | A transcript in the shape of section 5a. `--stop` is a 1-based stop number (default: the last). `--log-dir` holds `calls.jsonl` and `digests/`. | One `RunDigest` or `Abstain` as JSON. It runs the Digest call up to 3 times on `invalid_output` or `model_error`. With `--log-dir`, it saves a `RunDigest` to `<DIR>/digests/<transcript stem>.json`. |
| `priority interpret <transcript> [--stop N] [--log-dir DIR] [--program FILE] [--digest current\|previous] [--open-question FILE]` | As above. `--program` is a saved dspy program to load. `--digest` says whether the stored digest is of the run before (`previous`, default) or of this run (`current`). `--open-question` is a non-empty JSON list of questions in the AskUserQuestion input shape (`question` text, `options` list of `{label}`). | One JSON object: `status`, `needs_human`, `priority`, `steps`, `abstain`, `stop_kind`. `stop_kind` is `question` with `--open-question`, else `turn_end`. An Abstain gives null fields and an `abstain` object. |
| `priority brief <transcript> [--stop N]` | As above. | The stop brief text, or the abstain reason. Not JSON. |
| `priority read <session_file> [--program FILE] [--log-dir DIR] [--open-question FILE] [--stop N]` | A Claude Code, Pi, or OMP session file. | One Reading as JSON: the digest and the fields of `interpret`. A bad input prints `read failed: ...` to stderr and exits 1. |

The commands `replay`, `fixtures check`, `eval`, `optimise`, and `judge-check` are for the engineer.

Failures. A missing `--program` file, a program file that fails to load, or a bad `--open-question` file prints `interpret failed: ...` and exits 1. The question file error goes to stderr and the program errors go to stdout. Both happen before the model call.

## 6. Open items

- `replay/drills.py` imports `litellm`. `replay/replay_folder.py` imports `drills`, and `cli.py` imports `replay.replay_folder` lazily. No other module imports `replay`.
- The import-time read of `.env` (section 5) is open.
- `reading/digest_store.py` is imported by `cli.py`, `reading/read_session.py`, and `replay/replay_folder.py`.
- `optimiser/compare_report.py` probes `optuna` with `find_spec`. It does not import it.
- The `pyproject.toml` declares no `litellm` or `pydantic`. Both arrive through dspy `[INFERENCE]`.
