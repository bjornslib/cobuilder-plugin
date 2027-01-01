# Status: durable-native-leverage

These gates cover epics D1 to D4 of the design `durable-native-leverage`. The plan
replaces hand-rolled timers, SQLite table scraping, private Board mirrors, HTTP
polling, and manual tool or prompt wrappers with native `pi-durable` and `chord`
primitives.

- Gate 1 — Product: pending
- Gate 2 — Architecture: pending
- Gate 2b — Interaction design: pending (candidate n/a, Screens: none)
- Gate 3 — Program Design: pending
- Gate 4 — Slice plan, epic designs, and rubrics: pending
  - 4a Slice plan: pending
  - 4b Epic technical solution designs: pending
  - 4c Blind rubrics: pending

Design mode: durable-native-leverage
Memory (Gate 1): absent
Memory (before Gate 3, or Gate 2): absent

## Slices

- [ ] Slice 1 — Durable wakeup, `onWake`, and one-shot timers (`process_exit`, `board_wake`, `provider_recovery`)   score: —   note: —
- [ ] Slice 2 — Durable recurring tasks and event-driven outbox (`digest_runner`, `silent_watch`, `report_delivery`, `keep_awake`, `telegram_outbox`)   score: —   note: —
- [ ] Slice 3 — Crash-safe approval gates via `beforeTool` hooks and `api.memo` (`HeldStart`, `HeldPost`, `steer_team_lead`)   score: —   note: —
- [ ] Slice 4 — Official Durable read APIs replace SQLite table scraping (`waiting_work_report` and callers)   score: —   note: —
- [ ] Slice 5 — Conversation-scoped docs, rewindable forks, and Board private-doc decoupling (`defineDoc` audit and `seat.ts`)   score: —   note: —
- [ ] Slice 6 — Native `UsageDoc` and `DURABLE_TELEMETRY_SCHEMA` wiring for orchestrator spend and phase traces   score: —   note: —
- [ ] Slice 7 — Push-driven web gateway via `ConversationView` watches and `observeCommits` (SSE)   score: —   note: —
- [ ] Slice 8 — Chord host and remote contracts (`local`, `remote`, `webSocketLink`, `Principal` auth, `self.derive`)   score: —   note: —
- [ ] Slice 9 — Multi-client sync, live streaming, and `whenBusy: "steer"` co-steering across Browser, CLI, and Telegram   score: —   note: —
- [ ] Slice 10 — Dynamic `section(...)` prompts and `wrapTool(...)` tool composition   score: —   note: —
- [ ] Slice 11 — Upgrade readiness harness and compatibility suite across Durable and Board versions   score: —   note: —

## Escalated

## Notes for a fresh session

- All work in this program stays inside `priority-dev/hosts/durable/` and its tests.
- Team leads stay behind `CodingHarnessAdapter` (`pi --mode rpc` in `bwrap`).
- Epic E1 `engineerGrant` rules and vault redaction invariants must hold after every slice.
- Rubrics live under `.cobuilder/rubrics/durable-native-leverage/`.
