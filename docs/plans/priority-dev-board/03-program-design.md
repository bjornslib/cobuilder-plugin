# Program Design: priority-dev-board, epic E1

Grounded in `contracts.md` and ADR-0056. The package layout rules of
`docs/plans/priority-dev-vision/03-program-design.md` apply. The spike can change
each signature, and E2 to E7 get their own program design after it.

## Files

- `priority-dev/probes/board_seat/`
  - `package.json`, `run.md`, `spike-record.md`
  - `board_family_host.ts`: opens the host with the board, the orchestrator, and the seats
  - `bridge_model.ts`: the model that makes one board call and ends the turn
  - `seat_calls/seat_call_store.ts`: the call states and the restart write
  - `seat_calls/seat_call_queue.ts`: one call at a time for each seat, and the 90 second budget
  - `seat_calls/pending_outcomes.ts`: the report to the orchestrator and to the restarted lead
  - `board_runs/seat_post_run.ts`, `board_runs/sandboxed_lead_run.ts`, `board_runs/host_kill_run.ts`: the runs that give the record its output
- `priority-dev/team_lead_extension/priority-board.ts`: the Pi extension
- Each test sits beside its file.
- `priority-dev/package.json` and `package-lock.json`: the new workspace

## Types & signatures

```ts
type SeatCallState = "queued" | "in-flight" | "unknown" | "done";
type SeatCall = { requestId: string; leadId: string; args: BoardArgs; state: SeatCallState; result?: BridgeResult };
type PendingNotice = { request_id: string; action: string; thread_id?: string; outcome: string };
type PendingOutcome = PendingNotice & { lead_reported: boolean; orchestrator_notified: boolean };
type BridgeResult = { v: 1; ok: true; text: string; pending_outcomes?: PendingNotice[] }
                  | { v: 1; ok: false; reason: string; pending_outcomes?: PendingNotice[] };
type KillPoint = "queued" | "before-commit" | "after-commit" | "after-restart-write" | "after-orchestrator-send" | "before-response" | "after-response";

openBoardFamilyHost(o: { storeFile: string; leadIds: string[]; budgetMs?: number; at?(point: KillPoint): void }): Promise<BoardFamilyHost>;
interface BoardFamilyHost {
  callBoard(leadId: string, dialogId: string, args: BoardArgs): Promise<BridgeResult>;
  markLeadReported(leadId: string, requestIds: string[]): Promise<void>;
  orchestratorInputs(): Promise<string[]>;
  boardPosts(): Promise<{ threadId: string; author: string; text: string }[]>;
  close(): Promise<void>;
}
```

## Call stack

`sandboxed_lead_run` starts Pi through `teamLeadArgv`, reads `extension_ui_request`,
calls `callBoard`, writes `extension_ui_response`, then calls `markLeadReported`.
`callBoard` goes to the queue, the call store, the seat, the bridge model, and the Board tool.

## Test plan

- Real Durable 1.8.0 and real Board 0.13.0 in each test. No fake board.
- The kill tests start a child process and send `SIGKILL` at a named kill point.
- The live run of slice 2 gives output for the record. It is not part of the test suite.
- Test command: `cd priority-dev && npm test --workspace probes/board_seat`

## Least confident decisions

1. Durable may run an open seat turn by itself after a restart. The restart write must come first.
2. Board assumes that an agent turn calls its tool. The bridge model may need more than one step.
3. A sub agent of a team lead may load the extension from the same agent folder.
4. A kill between two stores of one step may leave a state that the four names do not cover.
