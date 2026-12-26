---
title: "Bounded Context Canvas — cobuilder-priority"
status: draft
type: architecture
id: BCC-COBUILDER-PRIORITY-001
last_verified: 2026-12-26
owner: bjoerns
related:
  - ../../standard.md
  - "docs/architecture/contexts/cobuilder-priority/boundary.yaml"
  - "docs/architecture/adr/ADR-0051-cobuilder-priority-reads-each-stop-of-a-live-session.md"
  - "docs/architecture/adr/ADR-0053-the-priority-reader-runs-in-pi-and-omp-on-a-shared-core-and-priority-transcripts.md"
  - "docs/architecture/adr/ADR-0054-an-orchestrator-on-one-pi-durable-host-reads-each-team-lead-stop-and-steers-through-a-gated-tool.md"
  - "docs/architecture/adr/ADR-0055-a-policy-rule-can-ask-an-http-decider-and-one-switch-turns-orchestrator-answers-on-and-off.md"
---

# Bounded Context Canvas — cobuilder-priority

> Documents `priority-dev/hosts/` to the [Architecture Documentation Standard](../../standard.md): the Claude Code mod, the Pi package, and the Durable host. Grounded in code as of 2026-12-26, commit `9657b828`.

## 1. Name & purpose

**cobuilder-priority**. An opt-in mod that reads each main-loop stop of a session that the person switched on, with the priority-dev interpreter. It shows each reading in a pane and keeps the person's marks. It sends a step only when the person presses Send or Edit, or answers a held question.

The context holds two more hosts.

- **Pi package** (`hosts/pi`). The same reader for Pi and OMP.
- **Durable host** (`hosts/durable`). One orchestrator reads each stop of a team lead. It sends a steer only through a gated tool. The engineer follows it on a web page or in Telegram (ADR-0054, ADR-0055).

## 2. Strategic classification

- **Support domain.** The mod and the Pi package feed the improvement of the priority-dev interpreter, and they decide nothing for the session. The Durable host does decide: its policy can allow a steer that no person pressed.
- **Model trait:** the mod is one TypeScript hooks module of 12 source files. A single engine seam (`$` and atoms) carries all the engine-bound code, as section 6 shows. The Durable host is one Node host of 75 source files in 22 outcome packages.

## 3. Ubiquitous language

| Term | Meaning inside this context |
|------|-----------------------------|
| [**Live reading**](../../../../DDD-VOCABULARY.md#live-reading) | What `priority interpret` prints for one stop, stored with its brief shape. |
| [**Reader switch**](../../../../DDD-VOCABULARY.md#reader-switch) | The per-session value that `/priority-on` and `/priority-off` set. |
| [**Reading mark**](../../../../DDD-VOCABULARY.md#reading-mark) | The person's right or wrong verdict and note on one live reading. |
| [**Reader pane**](../../../../DDD-VOCABULARY.md#reader-pane) | The side pane with one card per live reading. |
| [**Durable host**](../../../../DDD-VOCABULARY.md#durable-host) | The process that opens one Durable harness and holds the orchestrator. |
| [**Team lead**](../../../../DDD-VOCABULARY.md#team-lead) | The coding agent that runs one task for the orchestrator. |
| [**Steer gate**](../../../../DDD-VOCABULARY.md#steer-gate) | The check that decides each steer of the orchestrator. |
| [**Policy source**](../../../../DDD-VOCABULARY.md#policy-source) | The policy file of one Durable host. |
| [**Decider**](../../../../DDD-VOCABULARY.md#decider) | An HTTP endpoint that a policy rule asks. |
| [**Attention item**](../../../../DDD-VOCABULARY.md#attention-item) | A blocked steer that waits for the engineer. |

## 4. Inbound and outbound

- **Inbound.** The engine: the `classic.Stop`, `prompt.submit`, `turn.complete`, and `classic.UserPromptSubmit` events, the `AskUserQuestion` tool call, three slash commands, and the `Pane` and `AbovePrompt` renders. The priority-dev marketplace lists the plugin. `/cobuilder-priority:install` writes its settings after approval.
- **Outbound.** One process for each stop: `uv run priority read`, in the priority-dev folder (`core/queue_reader/priority_process.ts` only, through the process port of `engine_ports.ts`). A child `sh` process waits for a held question (`hold.ts`). `$.store` holds the readings, the marks, and the pending stops. `$.prompt` sends a chosen step.
- **Durable host inbound.** A team-lead stop from route R2a. An answer, a press, or a switch change from the web page. A Telegram message. A command line.
- **Durable host outbound.** Model calls through pi-ai. `pi --mode rpc` on the team-lead machine through pi-env. `priority read`, `cat`, and git through a process port. A decider request. The Telegram Bot API. One SQLite store, which only the host writes. The policy file and its change log.
- **Integration patterns.** Conformist to priority-dev (a process) and to the core (imports). An anticorruption layer for Telegram, a decider, git, and the machine.

## 5. Boundary facts (checked in code)

- **No import of the Python package.** The hooks import only `claude-code`, their own files, their types, and the core copy in `hosts/claude-code/core`.
- **One reading at a time.** The reader queue of the core keeps the busy state and one waiting stop. `reader.ts` builds one queue and holds no busy flag of its own.
- **No import of another plugin.** A grep of `hooks/` and `types/` finds no `plugins/` path and no `priority-dev/src` path. Only comments, the `uv run priority` argv, and test fixtures name priority-dev.
- **No import cycle.** `register` is the only root, and every other file has an inbound edge from a file above it. The leaves are `answers`, `hold`, and `engine_ports`, which imports only a core type.
- **One call reads the digest and its label.** `priority read` gives the brief shape, so a digest abstain after a stored digest is `digest-previous` with no second command.

## 6. Port seam: pure code and engine-bound code

A later design ports this plugin to another harness. Every import of `claude-code` is the seam.

| Class | Files | Engine use |
|-------|-------|------------|
| Pure (no import) | none: the name, label, and draft code is in the core copy | none |
| Pure parts of an engine file | `hold.ts` (`holdPaths`, `waitArgv`, `typedOr`, `answeredCount`, `allAnswered`, `answerOf`); `card.tsx` (`clock`, `firstDecide`); `types/index.d.ts` | none, except the type import in `hold.ts` |
| Store-bound | `answers.ts`, `act.ts`, `pane.tsx`, `band.tsx`, `engine_ports.ts` | `$.store`, `$.session` |
| Process-bound | `engine_ports.ts`, `hold.ts` (`holdInChild`, `drain`) | `$.process.run`, `$.process.spawn`, `$.fs` |
| Atom-bound | `act.ts`, `ask.ts`, `reader.ts`, `register.ts`, `band.tsx`, `pane.tsx` | `atom`, `read`, `update` |
| UI-bound | `card.tsx`, `keys.tsx`, `question.tsx`, `band.tsx`, `pane.tsx`, `act.ts` (`send`), `reader.ts` (`$.ui.status`, `toast`, `scroll`) | `$.ui.*`, `ui.render`, `$.prompt`, `$.clock` |

The queue and the held call are module values. They do not survive a reload, so the core's `pending_record.ts` keeps a record in `$.store`. The key `readings:` is written in the core `reader_queue.ts` and in `answers.ts`. The key `marks:` is written in `act.ts` and `answers.ts`. A port must keep each pair equal.

The core holds the reader queue, the card view, the draft text, and the policy. `hooks/hold.ts` still holds its own copy of four functions of the core `held_question.ts`.

## 7. Durable host: boundary facts and smells

- **One door for a send.** Only `steer_team_lead_tool.ts` calls `route.steer`. A press of the engineer uses the same tool with its own gate.
- **The gate is pure.** `steer_gate.ts` calls `evaluate` and no network. The steer tool asks the decider after the gate, through `decider_call/`.
- **Read-only readers.** The conversation view, the waiting-work report, and the two run logs open the store with `readOnly`.
- **No import of another host.** The Durable host imports the core source files, and no file of `hosts/pi` or `hosts/claude-code`.
- **No run-time import cycle between files.** Three type-level cycles exist: in the policy files of the core, between `decider_call` and `steer_gate`, and between `scenario_run` and `scenario_replay`.

**SMELL, probe imports.** `web_page_host.ts` lines 66 to 68 load three files of `priority-dev/probes`, and those probes import the host. ADR candidate: move the three into the host, or approve the edge.

**SMELL, package cycles.** `engineer_channels` imports `telegram_delivery` and `conversation_view`, and both import it back. ADR candidate: move the shared message parsers to a leaf package.

## 8. Public interface and owned state

- **Mod and Pi package.** The slash commands, the hooks, and the pane. They own the readings, the marks, and the pending records in the host store.
- **Durable host.** The command line of `web_page_host.ts`, the HTTP routes of the web gateway, and the decider request. It owns the SQLite store, the policy file and its change log, the job folders, the repo mirrors, and the Telegram delivery record.

## Open items

- A hot reload clears the queue. A reading in flight still stores its result.
- The transcript lag behind `Stop` is not measured (adapter-host.md section 7, question 3).
- `start_team_lead` keeps the tasks that it started in memory. After a restart, a repeat of a task can start a second team lead.

## C2 — Container diagram

```mermaid
flowchart LR
    mod[Claude Code mod] --> core[priority-core]
    pi[Pi package] --> core
    host[Durable host] --> core
    mod & pi -. process .-> cli[(priority-dev CLI)]
    host -. pi-env .-> lead[Team lead on a second machine]
    lead -. priority read .-> cli
    engineer((Engineer)) --> web[Web page] --> host
    engineer --> tg[Telegram] --> host
    host --> store[(SQLite store)]
    host -.-> decider[Decider endpoint]
    host -. SMELL .-> probes[priority-dev probes]
```

## C3 — Component diagram of the mod

```mermaid
flowchart LR
    register --> band & ask & pane & reader
    band --> card & reader
    pane --> act & card & keys & question & reader
    keys --> act & ask & card & hold & reader
    question --> ask & card & hold
    card --> act & reader
    act --> reader
    ask --> answers & hold & reader
    reader --> answers & engine_ports
    reader & act & card --> core[priority-core copy]
    core -. "uv run priority (process)" .-> PD[(priority-dev CLI)]
```

## C3 — Component diagram of the Durable host

```mermaid
flowchart LR
    channels[engineer_channels] <--> telegram[telegram_delivery]
    channels <--> view[conversation_view]
    channels --> oversight[team_lead_oversight]
    oversight --> gate[steer_gate]
    oversight --> send[steer_delivery]
    send --> gate
    send --> decider[decider_call]
    oversight --> stop[stop_delivery]
    oversight --> attention[attention_notification]
    stop --> jobs[repo_workspace and secret_sharing]
    channels --> policy[policy_source]
    gate --> core[priority-core]
    scenario[scenario_run and scenario_replay] --> view
```

**Key invariants (encoded in `boundary.yaml`):** `register` is the only root of the mod. `answers`, `hold`, and `engine_ports` import no hook file. The core's `priority_process.ts` is the only door of the mod and the Pi package to priority-dev, and it is a process, never an import. In the Durable host, only `steer_team_lead_tool.ts` sends a steer.

## Governing decisions

- [ADR-0051](../../adr/ADR-0051-cobuilder-priority-reads-each-stop-of-a-live-session.md)
- [ADR-0045](../../adr/ADR-0045-the-priority-dev-spike-measures-its-unknowns-probes-first.md)
- [ADR-0053](../../adr/ADR-0053-the-priority-reader-runs-in-pi-and-omp-on-a-shared-core-and-priority-transcripts.md)
- [ADR-0054](../../adr/ADR-0054-an-orchestrator-on-one-pi-durable-host-reads-each-team-lead-stop-and-steers-through-a-gated-tool.md)
- [ADR-0055](../../adr/ADR-0055-a-policy-rule-can-ask-an-http-decider-and-one-switch-turns-orchestrator-answers-on-and-off.md)
