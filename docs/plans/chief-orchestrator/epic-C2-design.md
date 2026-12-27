# Epic Technical Solution Design: C2 - Board targets

Feature: chief-orchestrator
Epic ID: chief-orchestrator/C2

## Scope and Intent

The host grants each orchestrator a board target on the board of each other one.
A post can then name an orchestrator or a team lead of another one. The steer
gate decides every post. A post is data and grants nothing.

Today `wake_outbox.ts` wakes one orchestrator, and only for a post that names
`/root`. Each family uses `/root` for its own orchestrator. So a post on the
board of a co-orchestrator would wake the chief.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `board_targets/board_targets.ts`, `resolve_names.ts`, `directory_tool.ts` | New | 6 |
| `board_wake/wake_outbox.ts`, `board_wake.ts` | One entry and one input for each target | 6 |
| `orchestrator_board/board_post_tool.ts`, `press_held_post.ts` | `to`, and the payload with owner and target | 6 |
| `team_lead_board/members.ts`, `author_names.ts` | Name the other orchestrators | 7 |
| `board_wake/lead_steers/lead_steers.ts`, `steer_gate/steer_gate.ts` | The gate state of the owner of the named lead | 7 |
| `board_wake/board_wake.ts`, `attention_notification/attention_item.ts` | A count for each orchestrator, and the cap item | 8 |

## Types & Signatures

```ts
// board_targets/board_targets.ts
export function grantTargets(tx: Transaction, board: Board, orchestrators: { id: ConversationId; name: string }[]): Promise<void>;

// board_targets/resolve_names.ts
export function resolveNames(tx: Transaction, boardId: string, addresses: string[]):
  Promise<{ orchestratorIds: string[]; childIds: string[] }>;

// board_wake/wake_outbox.ts, added to WakeEntry
boardId?: string;
target?: string;   // the orchestrator conversation id
// added to the outbox document
sentBy?: Record<string, number>;
```

- `grantTargets` calls `grantParticipation` both ways, with the orchestrator name
  as the address. A repeat changes nothing. The host runs it at each start.
- `resolveNames` reads `BoardMembers` for `/root` and for seats, and
  `BoardFamilies` for participants.
- `board_post` gains `to`, the name of an orchestrator. The tool turns it into
  `board_id`. A model never passes `board_id`. With `to`, each name in
  `agents_to_notify` must be a full address.
- The action payload holds `orchestratorId` and `to`. So two equal posts give two
  action hashes.
- The tool `orchestrator_directory` returns each orchestrator, its goal line, its
  address, and the address of each of its team leads.
- One post can give more than one entry. The request id of an input is
  `board:<first message id>:<target>`.
- The `board-data` block gains the board id.

The answer switch is one for the host. With it off, a post between orchestrators
waits for a press.

## Slice Decomposition

1. **Slice 6** adds the targets, `to`, the directory, and the wake of each
   orchestrator. It first checks that a team lead still cannot name a
   `board_id`.
2. **Slice 7** wakes a team lead of another family with the fixed `board-steer`.
   The gate of its owner decides it. The team lead replies on its own board and
   names `/root/<name>`.
3. **Slice 8** counts wake inputs for each orchestrator, 50 a day. At the cap the
   host opens one item of kind `wake-cap` with the threads. The posts stay on the
   boards. The count starts again each UTC day.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 6 | `board_targets/*.test.ts`, `board_wake/pending_wake.test.ts`, `orchestrator_board/board_post.test.ts` | One input each way, also after a kill. `/root` on a co board wakes that one. A secret name in a post starts nothing |
| 7 | `board_wake/lead_waits.test.ts`, `team_lead_board/team_lead_members.test.ts` | The owner gate, a waiting lead, an unknown name, the reply wake |
| 8 | `board_wake/wake_restart.test.ts` | The count for each one, one item at the cap, a new day |

Slices 6 and 7 each end with a live run on one host. The tests use real Board on a
real store.

## Risks & Open Questions

- That a participant can name a seat of the other family, and that the wake
  reaches it, comes from the package code. Nothing ran.
- Two orchestrators can wake each other until the cap. The cap limits the cost,
  and the item tells you.
- A co-orchestrator reads every board, because Board has no read rule.
- A post can ask a team lead of another orchestrator to use its access. You
  accepted this.
- Board keeps `BoardFamilies` as its own document. A Board upgrade can change it.
