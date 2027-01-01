# Product: durable-native-leverage

Grounded in `docs/architecture/designs/durable-native-leverage/intent.json` and
ADR-0069. This document covers epics D1 to D4 of `durable-native-leverage`.

## Problem

The host works for the engineer today, yet its internal plumbing is fragile across
crashes, noisy under load, and hard to upgrade. These faults affect daily use.

**Timers and waits that lose track or burn idle cycles (D1)**

- Seven separate timers manage retries, silent-stop alerts, exit checks, digests,
  board coalescing, studio awake beats, and daily reports by hand.
- An extra fast poller checks Telegram delivery four times a second even when no
  message changed.
- Approval presses for starts, board posts, and steers coordinate separate state
  records by hand, risking duplicate runs if the host dies mid-press.

**Fragile state reading and missing orchestrator cost (D2)**

- Six production paths open the store file directly and replay raw records instead
  of asking the store engine through its public read surface.
- The host mirrors an internal board member table, which blocks upgrading the
  board and runtime packages.
- Team leads report cost, while the orchestrator's own model spend and structured
  execution traces stay invisible.

**Polling lag and single-client friction (D3)**

- The web page refreshes by polling the full state snapshot on a repeating delay,
  adding lag and reopening the store file on every tick.
- Opening two browser tabs, a terminal client, and Telegram does not stream live
  progress together or let you steer an active run mid-flight.

**Manual prompt and tool wiring (D4)**

- Prompt instructions are patched with text replacement, and tool wrappers copy
  tool definitions by hand.
- No automated check verifies that package upgrades keep host behavior intact.

## Success metric

- Every scheduled wait, retry, and approval press survives a hard process kill with
  zero lost timers and zero duplicate starts, posts, or steers. Target: 100% of
  crash-restart tests pass.
- Zero production modules read raw internal store tables or private board tables.
  Target: zero direct table queries in production code.
- Web page updates and attention cards arrive on push with zero background HTTP
  polling loops. Target: under 200ms local delivery latency.
- Multiple open clients stay in sync on live replies and can steer an active run
  without breaking grant rules. Target: all multi-client tests pass.
- Package compatibility checks pass cleanly across clean and migrated stores.
  Target: full suite green.

## Announcement: the blog post before the feature

The host now runs on the runtime features built into its engine. Crashes and hard
restarts no longer drop pending retries, daily reports, or approval presses, and
idle polling loops are gone. Your web page updates immediately as work happens,
and multiple tabs, Telegram, and terminal clients share live replies and mid-run
steers. Orchestrator token spend sits beside team lead cost, and package upgrades
no longer break internal host queries.

## Screens

none

Existing tabs (`Work`, `Conversations`, `Board`, `Day report`, and `Settings`)
keep their exact layout, controls, and visual design. Live push updates refresh
existing elements in place without adding screens or dialogs.

## Order

Epic D1 builds first so timers, `onWake`, and approval gates sit on durable
tasks. Epic D2 follows to clean up state scopes, official read APIs, and spend
telemetry. Epic D3 adds live SSE watches and multi-client real-time sync on top
of the clean read model. Epic D4 finishes with prompt/tool composition and the
upgrade-readiness verification suite.
