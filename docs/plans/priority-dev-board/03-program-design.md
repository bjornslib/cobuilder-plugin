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

## Epic E2: orchestrator board

### Files

The files of `02-architecture.md`, section E2. Each new file sits with its test.
`priority-dev/hosts/durable/package.json` adds `@howaboua/pi-durable-board` 0.13.0.

### Types & signatures

```ts
type BoardPostArgs = { action: "post" | "reply" | "set_status"; thread_id?: string; channel_name?: string; new_channel_name?: string; status?: string; comment?: string; agents_to_notify?: string[]; text?: string };
type BoardPostAction = { kind: "board-post"; payload: BoardPostArgs; author: "orchestrator" };
type HeldPost = { actionHash: string; args: BoardPostArgs; state: "held" | "posted" | "denied" };
```

### Call stack

`board_post` → steer gate → `evaluate` → executor → Board tool.
`pressItem` → executor → Board tool.

### Test plan

- Real Durable 1.8.0 and real Board 0.13.0, a scripted model, no network.
- Restart tests start a child process and send `SIGKILL`.
- Command: `cd priority-dev && npm test --workspace hosts/durable --workspace core`

### Least confident decisions

1. An Allow press has no tool task. The host must call the Board tool with an
   execution interface of its own, and mark the held post in the same commit.
2. The native tool must keep the Board hooks while its writes are denied.
3. A rerun of an interrupted `board_post` must not post again.
4. The decider is not asked for `board-post`. A DECIDE rule gives ASK.

## Epic E3: team lead board tool

### Files

The files of `02-architecture.md`, section E3. The spike code in
`probes/board_seat/` is the source to copy from. Product code never imports it.

### Types & signatures

`team_lead_board/team_lead_board_contract.ts` holds the interface between the host
and the route:

```ts
type TeamLeadBoard = {
  callBoard(childId: string, dialogId: string, args: BoardArgs): Promise<BridgeResult>;
  markLeadReported(childId: string, requestIds: string[]): Promise<void>;
};
TeamLeadRoute.onBoard?(board: TeamLeadBoard): void;
```

The host creates a seat at the first call or start of a team lead, keyed by `childId`.

### Call stack

Route stdout event → `board_dialog` → `TeamLeadBoard.callBoard` → call store → seat
queue → seat turn → Board tool → `extension_ui_response` → `markLeadReported`.

### Test plan

- Real Durable 1.8.0 and real Board 0.13.0, a scripted orchestrator model, no network.
- Route tests with the fake second machine that the route tests use now.
- Restart tests with a child process and `SIGKILL`.
- One live run on the second machine for slice 11.
- Command: `cd priority-dev && npm test --workspace hosts/durable --workspace core --workspace probes/board_seat`

### Least confident decisions

1. How to keep `board` away from sub agents. A probe decides before slice 11.
2. A seat model must not change the orchestrator model.
3. After a host restart, no tool starts the same team lead again. E3 keeps its seat
   and its notices, and E4 tells the orchestrator.

## Epic E4: orchestrator wake and lead restart

### Files

The files of `02-architecture.md`, section E4.

### Types & signatures

```ts
type TeamLeadRecord = { childId: string; task: string; sessionFile: string; secrets: string[]; writable: string[]; startedAt: number };
TeamLeadRoute.adopt?(lead: TeamLeadRecord): Promise<void>;   // registers a lead with no process; restart() then starts it
```

The exact way the scan learns the `agents_to_notify` of a post comes from a probe
before slice 14.

### Test plan

- Real Durable 1.8.0 and Board 0.13.0, a scripted model, the fake second machine.
- Restart and crash tests with a child process and `SIGKILL`.
- One live run on the second machine.
- Command: `cd priority-dev && npm test --workspace hosts/durable --workspace core`

### Least confident decisions

1. Board stores no notify list in a saved post. The host must record it in a way
   that a crash cannot lose.
2. A restarted Pi on an old session file may not resume as expected.

## Epic E5: team lead wake

### Files

The files of `02-architecture.md`, section E5.

### Types & signatures

```ts
type BoardSteerAction = { kind: "board-steer"; payload: { childId: string; threadId: string; lastMessageId: string; text: string }; author: "host" };
```

### Test plan

- Real Durable 1.8.0 and Board 0.13.0, a scripted model, the fake second machine.
- Policy tests in core and in the policy source.
- Restart tests with a child process.
- Command: `cd priority-dev && npm test --workspace hosts/durable --workspace core`

### Least confident decisions

1. An outbox entry that names both the orchestrator and a lead is deleted when the
   orchestrator gets its input. The lead must keep its own copy.
2. Entries saved before E5 name leads and are still unsent. E5 drops them, so no
   stale steer goes out.
3. A lead that does not run gets no steer. The post stays on the board.

## Epic E8: agents that know their role

`epic-E8-design.md` holds the files, the types, and the test plan.

- Sub agents inherit `promptSnippet` and `promptGuidelines`, but not a custom
  prompt section. A live run of E3 showed this.
- Tests: the tool names of each prompt against its registered tools, both Pi
  modes, and the live runs.

## Epic E9: studio host

`epic-E9-design.md` holds the files, the types, and the test plan.

- The limits of the sleep rule are settings of the host. Their defaults are 2
  hours of idle time and 8 hours of waiting. The live run uses short ones.
- Tests: Vitest in `hosts/durable` for the TypeScript, pytest in `tests/tools`
  for the shell scripts, with stand-in commands on `PATH`.
- Command: `cd priority-dev && npm test --workspace hosts/durable --workspace core --workspace probes/board_seat && uv run pytest tests -q`

## Epic E6: board view

`contracts.md`, "The board view", holds the two shapes.

- The host reads the saved threads of Board (`readSavedThreads`) with the
  orchestrator as the root. It writes nothing.
- A post author is a board address. `/root` is the orchestrator. Another address
  maps to its team lead through the seat registry.
- The page keeps the post count that the engineer has seen for each thread in
  `localStorage`.
- Tests: a real host and store for the routes, a fake DOM for the page.
