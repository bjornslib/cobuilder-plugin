---
title: "Bounded Context Canvas — cobuilder-priority"
status: draft
type: architecture
id: BCC-COBUILDER-PRIORITY-001
last_verified: 2026-12-22
owner: bjoerns
related:
  - ../../standard.md
  - "docs/architecture/contexts/cobuilder-priority/boundary.yaml"
  - "docs/architecture/adr/ADR-0051-cobuilder-priority-reads-each-stop-of-a-live-session.md"
---

# Bounded Context Canvas — cobuilder-priority

> Documents `priority-dev/hosts/` to the [Architecture Documentation Standard](../../standard.md). Sections 3 to 7 and the diagram describe the Claude Code mod; section 8 names the other two hosts. Checked on 2026-12-22 against commit 55f0ea4f: the import graph of the Durable source files.

## 1. Name & purpose

**cobuilder-priority**. An opt-in mod that reads each main-loop stop of a session that the person switched on, with the priority-dev interpreter. It shows each reading in a pane and keeps the person's marks. It carries out no step of a reading.

## 2. Strategic classification

- **Support domain.** It feeds the improvement of the priority-dev interpreter. It decides nothing for the session.
- **Model trait:** three TypeScript hosts: the Claude Code hooks module, the Pi and OMP package, and the Durable orchestrator host. In the mod, a single engine seam (`$` and atoms) carries all the engine-bound code; see section 6.

## 3. Ubiquitous language

| Term | Meaning inside this context |
|------|-----------------------------|
| [**Live reading**](../../../../DDD-VOCABULARY.md#live-reading) | What `priority interpret` prints for one stop, stored with its brief shape. |
| [**Reader switch**](../../../../DDD-VOCABULARY.md#reader-switch) | The per-session value that `/priority-on` and `/priority-off` set. |
| [**Reading mark**](../../../../DDD-VOCABULARY.md#reading-mark) | The person's right or wrong verdict and note on one live reading. |
| [**Reader pane**](../../../../DDD-VOCABULARY.md#reader-pane) | The side pane with one card per live reading. |

## 4. Inbound and outbound

- **Inbound.** The engine: the `classic.Stop`, `prompt.submit`, `turn.complete`, and `classic.UserPromptSubmit` events, the `AskUserQuestion` tool call, three slash commands, and the `Pane` and `AbovePrompt` renders. The priority-dev marketplace lists the plugin. `/cobuilder-priority:install` writes its settings after approval.
- **Outbound.** One process for each stop: `uv run priority read`, in the priority-dev folder (built in `core/queue_reader/priority_process.ts`, run through the process port of `engine_ports.ts`). A child `sh` process waits for a held question (`hold.ts`). `$.store` holds the readings, the marks, and the pending stops. `$.prompt` sends a chosen step.

## 5. Boundary facts (checked in code)

- **No import of the priority package.** The hooks import only `claude-code`, their own files and types, and the committed core copy in `hosts/claude-code/core`.
- **One reading at a time.** The core's `reader_queue.ts` keeps a busy flag and the newest waiting stop; `reader.ts` holds the one queue.
- **No import of another plugin.** A grep of `hooks/` and `types/` finds no `plugins/` path and no `priority-dev` import. Only comments, the `uv run priority` argv, and test fixtures name priority-dev.
- **No import cycle.** `register` is the only root, and every other file has an inbound edge from a file above it. The leaves are `answers` and `hold`.
- **One call reads the digest and its label.** `priority read` gives the brief shape, so a digest abstain after a stored digest is `digest-previous` with no second command.

## 6. Port seam: pure code and engine-bound code

A later design ports this plugin to another harness. Every import of `claude-code` is the seam.

| Class | Files | Engine use |
|-------|-------|------------|
| Pure (no import) | none: the name, label, and draft code is in the core copy | none |
| Pure parts of an engine file | `hold.ts` (`holdPaths`, `waitArgv`, `typedOr`, `answeredCount`, `allAnswered`, `answerOf`); `card.tsx` (`clock`, `firstDecide`); `types/index.d.ts` | none, except the type import in `hold.ts` |
| Store-bound | `answers.ts`, `reader.ts` (`afterSave`), `engine_ports.ts` | `$.store`, `$.session` |
| Process-bound | `engine_ports.ts`, `hold.ts` (`holdInChild`, `drain`) | `$.process.run`, `$.process.spawn`, `$.fs` |
| Atom-bound | `act.ts`, `ask.ts`, `reader.ts`, `register.ts`, `band.tsx`, `pane.tsx` | `atom`, `read`, `update` |
| UI-bound | `card.tsx`, `keys.tsx`, `question.tsx`, `band.tsx`, `pane.tsx`, `act.ts` (`send`), `reader.ts` (`$.ui.status`, `toast`, `scroll`) | `$.ui.*`, `ui.render`, `$.prompt`, `$.clock` |

The reader's queue, busy flag, and held-call flag live in module memory. They do not survive a reload, so the core's `pending_record.ts` keeps a record in `$.store`. The store key strings `readings:`, `marks:`, and `asked:` are written in more than one place (`answers.ts`, `act.ts`, and `readingsKey` of the core's `reader_queue.ts`), so a port must keep them equal.

## 7. Open items

- A hot reload clears the queue. A reading in flight still stores its result.
- The transcript lag behind `Stop` is not measured (adapter-host.md section 7, question 3).

## C3 — Component diagram

```mermaid
flowchart LR
    register --> band & ask & pane & reader
    band --> card & reader
    pane --> act & card & keys & question & reader
    keys --> act & ask & hold & reader
    question --> ask & card & hold
    card --> act & reader
    act --> reader
    ask --> answers & hold & reader
    reader --> answers & engine_ports
    act & band & card & keys & pane & reader & engine_ports --> core[(core copy)]
    core -. "uv run priority (process)" .-> PD[(priority-dev CLI)]
```

**Key invariants (encoded in `boundary.yaml`):** `register` is the only root; `answers`, `engine_ports`, and `hold` are leaves among the hook files; `priority_process.ts` of the core is the only door to priority-dev, and it is a process, never an import.

## 8. The other two hosts

- **Pi and OMP package** (`hosts/pi`): the same reader as an extension. It takes the core through `hosts/pi/core`.
- **Durable host** (`hosts/durable`): one orchestrator on Pi Durable that reads each team lead stop, gates each steer by the core policy, and reaches the engineer by web page and Telegram. It imports `priority-dev/core` directly. Its orchestrator reads the Agent board (`orchestrator_board/`) and posts on it only through `board_post`, which the same policy gates; a held post waits for the press of the engineer. A team lead reads and posts on the board through one `board` tool, which the host answers in a seat conversation (`team_lead_board/`). The steer gate does not decide those posts. The launch reads `team_lead_extension/priority-board.ts` as text and installs it. A board post that names `/root` wakes the orchestrator (`board_wake/`). A post that names a team lead sends that lead the fixed steer through the gate; a lead that waits on the engineer needs a press first (`waiting_lead/`). The web page shows the boards read-only in its `Board` tab (`board_view/`). The host keeps a record of each team lead and can restart one (`team_lead_registry/`). The models come from `model_settings/`, and `host.env.example` names their variables.
- **As found:** `hosts/durable/engineer_channels/web_page_host.ts` imports files of `priority-dev/probes/`, and those probes import the host back. No forbidden rule covers this edge.

## Governing decisions

- [ADR-0051](../../adr/ADR-0051-cobuilder-priority-reads-each-stop-of-a-live-session.md)
- [ADR-0045](../../adr/ADR-0045-the-priority-dev-spike-measures-its-unknowns-probes-first.md)
- [ADR-0054](../../adr/ADR-0054-an-orchestrator-on-one-pi-durable-host-reads-each-team-lead-stop-and-steers-through-a-gated-tool.md)
- [ADR-0055](../../adr/ADR-0055-a-policy-rule-can-ask-an-http-decider-and-one-switch-turns-orchestrator-answers-on-and-off.md)
