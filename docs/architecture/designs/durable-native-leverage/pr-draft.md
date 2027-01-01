## Problem

`priority-dev/hosts/durable` pins `@earendil-works/pi-durable@1.8.0`, `@earendil-works/chord@1.8.0`, and `@howaboua/pi-durable-board@0.13.0`, yet bypasses native runtime primitives in four places. Seven `setTimeout` and `setInterval` schedulers plus a 250ms `setInterval` poller manage timers outside Durable. Six production callers scrape Durable SQLite tables through `waiting_work_report.ts`, and `seat.ts` mirrors private Board doc `howaboua.agents.board.members`. The web UI polls `/api/state` over HTTP while `chord` sits unused, and `oversight_host.ts` composes prompts and board tools manually.

## Why this approach

Every replacement uses capabilities already present in the installed packages without changing user-facing page tabs or moving team leads out of `CodingHarnessAdapter` sandboxes. Deleting SQLite table scraping and private Board doc mirrors removes the coupling that blocks upgrading Durable and Board past `1.8.0` and `0.13.0`.

## Epics

1. `D1`: replace seven timer loops, the outbox poller, and ad-hoc approval gates with `defineTask`, `sleepUntil`, `background` tasks, `onWake`, `observeCommits`, and `hook(ToolTask, { beforeTool })` with `api.memo`.
2. `D2`: eliminate direct `node:sqlite` queries and private Board mirrors using `snapshot`, `scanDocuments`, `session.entries()`, conversation-scoped rewindable docs, `UsageDoc`, and `DURABLE_TELEMETRY_SCHEMA`.
3. `D3`: replace `/api/state` polling with `ConversationView` watches over SSE, then add Chord `remote()`/`local()` contracts over `webSocketLink` with `Principal` auth and `whenBusy: "steer"` co-steering.
4. `D4`: adopt `section(...)` and `wrapTool(...)` composition and add an upgrade-readiness compatibility suite.

## Out of scope

- New UI tabs, visual redesigns, or layout changes.
- Replacing `CodingHarnessAdapter` (`pi --mode rpc` in `bwrap`) for team leads.
- Weakening Epic E1 `engineerGrant` rules or team lead vault isolation.
- Multi-studio clustering or modifying upstream `@earendil-works/pi-durable` packages.

## How this was tested

Each slice ships with automated unit, integration, and `SIGKILL` crash/restart tests under `priority-dev/hosts/durable`, plus static guards banning production `node:sqlite` queries on Durable schema tables and private Board docs.

## Where to focus

Whether `beforeTool` and `api.memo` survive `SIGKILL` with zero duplicate starts, posts, or steers. Whether `onWake` preserves studio idle sleep rules. Whether Chord `whenBusy: "steer"` preserves `engineerGrant` boundaries. Whether all production callers are decoupled from Durable SQLite internals and private Board schemas.
