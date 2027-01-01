---
title: "ADR-0069: the host uses native Durable tasks, official read APIs, watches, Chord contracts, and extension composition"
status: active
type: architecture
last_verified: 2027-01-01
owner: bjoerns
id: ADR-0069
name: "Native Durable tasks, watches, and Chord multiplayer in the host"
state: tentative
groups: [priority-dev, orchestration, durable]
problem: "The Durable host underuses pi-durable and chord. Seven setTimeout and setInterval loops plus one 250ms outbox poller reimplement durable scheduling. Production code scrapes internal SQLite tables and mirrors a private Board document. The web page polls full snapshots over HTTP, and prompt and tool composition uses manual string splices and object spreads."
decision: "Move all seven schedulers and the outbox poller onto defineTask with sleepUntil, background tasks, onWake, and observeCommits. Park approval gates with beforeTool hooks and api.memo. Replace SQLite scraping and private Board mirrors with official Durable and Board read APIs, conversation-scoped rewindable docs, UsageDoc, and DURABLE_TELEMETRY_SCHEMA. Replace HTTP polling with ConversationView watches and Chord contracts over WebSocket links. Replace prompt splices and tool spreads with section and wrapTool."
alternatives:
  - option: "Keep setTimeout and setInterval loops with manual defineDoc deadlines."
    rejected_because: "Each loop duplicates persistence, drift handling, and shutdown cleanup that Durable tasks and onWake already guarantee."
  - option: "Keep waiting_work_report SQLite table queries behind a thin wrapper."
    rejected_because: "Reading internal tables and replaying Chord deltas couples the host to private storage schemas and blocks Durable and Board upgrades."
  - option: "Build a custom WebSocket protocol instead of Chord contracts."
    rejected_because: "Chord is already installed and provides typed state, derives, Principal admission, and WebSocket links."
  - option: "Move team leads into Durable conversations instead of CodingHarnessAdapter."
    rejected_because: "Team leads run inside bwrap sandboxes over pi --mode rpc under ADR-0058 and must keep host isolation."
forces:
  - "priority-dev/hosts/durable pins @earendil-works/pi-durable@1.8.0, @earendil-works/chord@1.8.0, and @howaboua/pi-durable-board@0.13.0."
  - "Only priority.held_post_press and priority.end_repeated_run use defineTask today, while seven timer schedulers and one 250ms interval poller run outside Durable."
  - "Six production callers use waiting_work_report.ts to open Durable SQLite tables directly, and seat.ts mirrors private doc howaboua.agents.board.members."
  - "All 26 custom defineDoc stores use scope session and disable checkpoints, and UsageDoc and DURABLE_TELEMETRY_SCHEMA sit unused."
  - "The web page polls /api/state on a setTimeout loop while @earendil-works/chord sits unused as a runtime."
related_decisions:
  - {type: amends, target: ADR-0054}
  - {type: amends, target: ADR-0056}
  - {type: is-related-to, target: ADR-0059}
  - {type: is-related-to, target: ADR-0061}
  - {type: is-related-to, target: ADR-0067}
related_concerns: []
history:
  - { state: tentative, date: 2027-01-01, note: "Program design and blind rubrics authored for durable-native-leverage epics D1 to D4." }
maps_to:
  context: cobuilder-priority
  modules:
    - priority-dev/hosts/durable/provider_recovery
    - priority-dev/hosts/durable/stop_delivery
    - priority-dev/hosts/durable/attention_notification
    - priority-dev/hosts/durable/day_report
    - priority-dev/hosts/durable/keep_awake
    - priority-dev/hosts/durable/board_wake
    - priority-dev/hosts/durable/telegram_delivery
    - priority-dev/hosts/durable/waiting_work_report
    - priority-dev/hosts/durable/team_lead_board
    - priority-dev/hosts/durable/engineer_channels
    - priority-dev/hosts/durable/team_lead_oversight
    - priority-dev/hosts/durable/orchestrator_board
  rule: "No production host module may open Durable SQLite tables directly or read private Board docs. Team leads stay behind CodingHarnessAdapter."
delivers:
  capability: "Crash-safe durable scheduling, schema-safe reads, live multi-client sync, and clean package upgrades."
  benefit: "Kills lose zero timers or gates, polling load disappears, and Durable and Board upgrade cleanly past 1.8.0 and 0.13.0."
  beneficiary: [developer, operator]
related:
  - "docs/plans/durable-native-leverage/01-product.md"
  - "docs/plans/durable-native-leverage/04-slices.md"
  - "docs/architecture/designs/durable-native-leverage/goal.json"
---

# ADR-0069: native Durable tasks, watches, and Chord multiplayer in the host

## Context

`priority-dev/hosts/durable` runs on `@earendil-works/pi-durable@1.8.0`, `@earendil-works/chord@1.8.0`, and `@howaboua/pi-durable-board@0.13.0`. Earlier programs built working features fast by adding Node timers, direct SQLite queries, HTTP polling, and prompt string replacements around Durable. Those shortcuts now create four structural gaps.

First, only two `defineTask` tasks exist (`priority.held_post_press` and `priority.end_repeated_run`). Seven separate `setTimeout` and `setInterval` loops persist due times in `defineDoc` and re-arm on `start()`, plus a 250ms `setInterval` poller in `telegram_outbox.ts`. Second, `waiting_work_report.ts` opens Durable SQLite tables directly and replays `@earendil-works/chord/delta` for six production callers, while `seat.ts` mirrors private `howaboua.agents.board.members`. All 26 custom `defineDoc` stores use `scope: "session"`, while `UsageDoc` and `DURABLE_TELEMETRY_SCHEMA` sit unused. Third, the web UI polls `/api/state` via `setTimeout`, leaving `session.watch()` and `@earendil-works/chord` unused. Fourth, `oversight_host.ts` splices prompt rules by string `.replace()` and wraps board tools by object spread.

## Decision

**Durable tasks and approval hooks (D1).** Replace all seven Node timer schedulers with `defineTask` phase machines using `runtime.sleepUntil` and `tx.createTask(..., { background: true })`. Wire `HarnessOptions.onWake` into `keep_awake` and studio idle checks. Replace the 250ms `telegram_outbox.ts` poller with `harness.observeCommits` wakeups. Park approval gates (`HeldStart`, `HeldPost`, `steer_team_lead`) on `hook(ToolTask, { beforeTool })` with `api.memo` so a crash or kill never duplicates a start, post, or steer.

**Official read model and telemetry state (D2).** Delete direct SQLite table scraping from production paths. Use `harness.snapshot`, `tx.scanDocuments`, `session.entries()`, and `ConversationView` across all six callers and `waiting_work_report`. Move per-conversation state to `scope: "conversation"` with `history: "rewindable"` and `fork: "asOf"` where forks apply. Remove the private `howaboua.agents.board.members` mirror from `seat.ts`. Enable `UsageDoc` and `DURABLE_TELEMETRY_SCHEMA` for orchestrator spend and content-free phase traces.

**Live watch and Chord multiplayer (D3).** Replace HTTP polling in `web_gateway.ts` and `page_view.js` with push streams driven by `session.watch()` and `harness.observeCommits`. Model host and workspace views as `@earendil-works/chord` contracts (`local()`, `remote()`, `webSocketLink`, `self.derive`, `Principal` auth). Support multi-client browser, Telegram, and CLI sync with live streaming and `whenBusy: "steer"` co-steering under the Epic E1 grant guard.

**Composition and upgrade path (D4).** Replace the `.replace("<!-- reply rules -->", ...)` splice in `oversight_host.ts` with dynamic `section(...)` renders. Replace manual tool object spreads with `wrapTool(...)`. Keep team leads behind `CodingHarnessAdapter` (`pi --mode rpc` in `bwrap`). Add an upgrade compatibility test suite verifying clean decoupling from Durable and Board internals.

## Consequences

- **Positive:** crash and `SIGKILL` recovery relies on one tested Durable scheduler instead of seven ad-hoc timer stores.
- **Positive:** polling disappears from `telegram_outbox.ts` and the web UI.
- **Positive:** Durable and Board can upgrade past `1.8.0` and `0.13.0` without breaking SQLite queries or private doc mirrors.
- **Constraint introduced:** no production file in `priority-dev/hosts/durable` may import `node:sqlite` to read Durable schema tables or define private Board doc schemas.
- **Negative:** Chord contract bindings and `beforeTool` park migration add initial schema and migration tests that must pass before deployment.

## Value delivered

- **New capability:** crash-safe task scheduling, live multi-client push streaming, and content-free telemetry.
- **Benefit:** zero duplicate starts or lost timers across restarts, instant UI updates, and safe package upgrades.
- **Beneficiary:** the engineer as developer and as operator.

## Maps to

The modules in the frontmatter. The slice plan `docs/plans/durable-native-leverage/04-slices.md` and epic designs `epic-D1-design.md` to `epic-D4-design.md` hold the work.
