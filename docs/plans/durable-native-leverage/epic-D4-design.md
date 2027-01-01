# Epic Technical Solution Design: D4, Composition and upgrade readiness

Feature: durable-native-leverage
Epic ID: durable-native-leverage/D4

## Scope and Intent

Today `team_lead_oversight/oversight_host.ts:71-73` assembles the orchestrator's prompt via `readFileSync(...).replace("<!-- reply rules -->", ...)`, which bakes static text once rather than recording dynamic prompt sections in Durable's transcript. Meanwhile, `orchestrator_board/read_only_board.ts` and `team_lead_oversight/oversight_tools.ts` wrap tools by copying object literals (`{ ...board.tool, execute: ... }` and `{ ...tool, execute: ... }`) instead of using `wrapTool(...)` from `@earendil-works/pi-durable`.

This epic moves prompt and tool composition onto native `section(...)` and `wrapTool(...)`, keeps team leads strictly isolated behind `CodingHarnessAdapter` (`pi --mode rpc` in `bwrap`), and delivers an automated compatibility and static-guard test suite proving the host is ready to upgrade `@earendil-works/pi-durable` past `1.8.0` and `@howaboua/pi-durable-board` past `0.13.0`.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `team_lead_oversight/oversight_host.ts` | Replace `.replace("<!-- reply rules -->", ...)` with dynamic `section("priority.reply_rules", ...)` extension registration | 10 |
| `orchestrator_board/read_only_board.ts` | Replace manual `{ ...board.tool, ... }` spread wrapper with `wrapTool(board.tool, ...)` | 10 |
| `team_lead_oversight/oversight_tools.ts` | Replace manual `byName` spread wrapper with `wrapTool(tool, ...)` | 10 |
| `team_lead_oversight/upgrade_compat.test.ts` (new) | Automated compatibility suite: pre-1.8 store fixture migration, `defineTask` checkpoints, `UsageDoc`, `ConversationView`, public Board API checks, `CodingHarnessAdapter` isolation, and static ban on SQLite scraping / private Board docs | 11 |

## Types & Signatures

```ts
// Slice 10: Dynamic prompt section in team_lead_oversight/oversight_host.ts
export function replyRulesSection(readRules: () => string): PromptSection<ToolRegistration>;
// Registers via:
// section("priority.reply_rules", async (_ctx, _api) => readRules(), { tag: true })

// Slice 10: wrapTool usage in read_only_board.ts and oversight_tools.ts
export function readOnlyBoard(
  board: ReturnType<typeof createBoard>,
  isOrchestrator: (id: ConversationId) => boolean,
): Extension;
// Uses wrapTool(board.tool, (base) => ({
//   ...base,
//   parameters: { ...base.parameters, properties: { ...base.parameters.properties, ...READ_FIELDS } },
//   execute: async (args, api, context) => { ... },
// }))

export function wrapByName<A extends { childId: string }, T extends ToolRegistration>(
  names: ReadonlyMap<string, string>,
  tool: T,
): Wrap<T>;

// Slice 11: Compatibility suite assertions in upgrade_compat.test.ts
export type UpgradeCompatReport = {
  noSqliteScraping: boolean;
  noPrivateBoardDocs: boolean;
  codingHarnessIsolated: boolean;
  fixtureMigrated: boolean;
};
```

**Why `section(...)` matters for replay and forks.** When `oversight_host.ts` registers reply rules via `section("priority.reply_rules", ...)`, Durable records the rendered section inside the run's transcript context. If reply rules or policy guidance change between runs, or when a conversation forks or restarts, Durable replays exact historical prompt state instead of silently mutating past context.

**Why `wrapTool(...)` matters for upgrades.** `wrapTool(tool, wrapper)` guarantees that future `pi-durable` metadata fields (`replay`, `executionMode`, `executionHints`, `outputLimits`, `callers`, `structuredOutputSchema`) and park-forwarding invariants are preserved automatically when `@howaboua/pi-durable-board` or `pi-durable` adds properties to `ToolRegistration`.

**Preserving `CodingHarnessAdapter`.** Team leads continue to run outside Durable's model loop inside `bwrap` sandboxes over `pi --mode rpc` via `coding_harness/pi/`. No team lead is converted into a Durable conversation.

## Slice Decomposition

1. **Slice 10** converts the `<!-- reply rules -->` splice in `oversight_host.ts` to `section(...)` and converts `readOnlyBoard` and `byName` wrappers to `wrapTool(...)`, keeping `CodingHarnessAdapter` unchanged.
2. **Slice 11** builds the upgrade-readiness compatibility and static-guard suite (`upgrade_compat.test.ts`) verifying clean stores, legacy store migration, `defineTask` / `beforeTool` replay, `UsageDoc`, `ConversationView`, Chord contracts, and zero forbidden imports or private schemas.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 10 | `team_lead_oversight/prompt_section.test.ts`, `orchestrator_board/read_only_board.test.ts`, `team_lead_oversight/oversight_tools.test.ts` | `section("priority.reply_rules")` renders and records in Durable transcript entries. Updating rules reflects on next run without losing prior history. `wrapTool` preserves `board.tool` executionHints/replay metadata and enforces orchestrator read-only refusal and `byName` resolution. Board E8 prompt tests and `no_probe_imports.test.ts` pass |
| 11 | `team_lead_oversight/upgrade_compat.test.ts` | Static AST/regex scan confirms zero production `node:sqlite` queries on `documents`/`document_revisions`/`conversations`/`submissions` and zero `howaboua.agents.board.members` references. Pre-upgrade SQLite fixture opens and resumes tasks, `Seats`, `WatchCursor`, `UsageDoc`, and `ConversationView` cleanly. `CodingHarnessAdapter` still isolates team leads in `bwrap` |

## Risks & Open Questions

- Check `orchestrator.md` tests (including board E8 prompt tests) to ensure `section("priority.reply_rules", ...)` tagged output matches expected prompt structure or updates those assertions cleanly without weakening reply rules.
- `wrapTool` expects `ToolRegistration` registered in an `Extension`'s `wraps` array rather than `tools` array when wrapping an already-registered tool (`board.extension` vs. replacing `tools: [tool]`). Slice 10 must verify whether `readOnlyBoard` uses `wraps: [wrapTool(board.tool, ...)]` alongside `board.extension` so Board's own tool registration and `wrapTool` chain cleanly.
