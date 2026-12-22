# Architecture: priority-dev-board, epic E1

Grounded in `docs/architecture/designs/priority-dev-board/contracts.md` and
ADR-0056. Each line is a prediction until the spike confirms it.

## Fit

| Module | Role | Change |
|---|---|---|
| `priority-dev/probes/board_seat/` | The spike: a Durable host with a board, seats, the call store, and the runs | New |
| `priority-dev/team_lead_extension/priority-board.ts` | The Pi extension with one tool, `board` | New. E3 keeps this file |
| `priority-dev/package.json` and its lock file | The workspace list, and Board 0.13.0 | One workspace, one pinned package |
| `priority-dev/hosts/durable/` | Launch, sandbox, and quoting code that the spike calls | No change |
| `priority-dev/core/` | The policy core | No change |

## Endpoints

none. The spike uses the stdin and stdout pipe of `pi --mode rpc`.

## Data

- One temporary SQLite store for each run. The Durable host is its one writer.
- New Durable documents in that store: seat calls and pending outcomes.
- No real store and no real job folder of the engineer is opened.

## Flow

1. The host opens a store and makes an orchestrator and one seat in its board family.
2. A team lead calls `board`. The extension opens an `editor` dialog that holds the call.
3. The host stores the call as `queued`, then `in-flight`, and runs it in the seat.
4. The bridge model makes one board tool call. It calls no model provider.
5. The host stores the result as `done` and answers the dialog.
6. After a host kill, the restart marks open calls `unknown` and reports each one.

## External

- `@howaboua/pi-durable-board` 0.13.0, pinned. It needs Durable 1.8.0, which the repo already pins.
- Slice 2 runs on the Lightning studio with Pi 1.8.0 and bubblewrap. It uses the model key that the studio holds, `OLLAMA_API_KEY`. It costs a few short model turns.
- Slices 1, 3, and 4 run on this Mac with no model provider and no key.

## Epic E2: orchestrator board

| Module | Role | Change |
|---|---|---|
| `priority-dev/hosts/durable/orchestrator_board/` | Board on the live host, the native tool with denied writes, `board_post`, the held post | New |
| `priority-dev/hosts/durable/team_lead_oversight/oversight_host.ts` | Installs the board for the orchestrator, also in a store that exists | Changed |
| `priority-dev/hosts/durable/engineer_channels/engineer_press.ts` | An Allow press runs the held post | Changed |
| `priority-dev/hosts/durable/attention_notification/` | An item can hold a board post | Changed |
| `priority-dev/hosts/durable/policy_source/` | Adds `board-post` to `orchestrator-reply` in a policy file that exists | Changed |
| `priority-dev/core/policy_execution/` | `isSteer` accepts `board-post`; the rule file lists it | Changed, then `npm run sync-core` |

Flow: `board_post` builds one action, the gate runs `evaluate`, ALLOW runs the post,
ASK stores it and opens an attention item, DENY posts nothing.

## Epic E3: team lead board tool

| Module | Role | Change |
|---|---|---|
| `priority-dev/hosts/durable/team_lead_board/` | Seats, the call checks, the bridge model, the call store, pending outcomes | New |
| `priority-dev/hosts/durable/stop_delivery/` | The route answers board dialogs and copies the extension for each team lead | Changed |
| `priority-dev/hosts/durable/team_lead_oversight/oversight_host.ts` | Gives the route the board of the team leads | Changed |
| `priority-dev/hosts/durable/orchestrator_board/` | The write refusal applies to the orchestrator conversation only | Changed |
| `priority-dev/team_lead_extension/priority-board.ts` | The `board` tool of the team lead only | Changed for sub agents |

Flow: `board` → `editor` dialog on the pipe → route → `TeamLeadBoard.callBoard` →
checks → seat → bridge model → Board tool → dialog response.

## Epic E4: orchestrator wake and lead restart

| Module | Role | Change |
|---|---|---|
| `priority-dev/hosts/durable/team_lead_registry/` | The stored record of each team lead, and the restart tool | New |
| `priority-dev/hosts/durable/stop_delivery/` | The route takes over a lead from its record | Changed |
| `priority-dev/hosts/durable/board_wake/` | The wake scan, the watermark, the caps, and the `board-pending` input | New |
| `priority-dev/hosts/durable/team_lead_oversight/oversight_host.ts` | Loads the records and starts the wake | Changed |
| `priority-dev/hosts/durable/team_lead_board/` and `orchestrator_board/` | Record each post that names the orchestrator | Changed |

Flow: a post commits → the scan finds posts after the watermark that name the
orchestrator → one input → the watermark moves.

## Epic E5: team lead wake

| Module | Role | Change |
|---|---|---|
| `priority-dev/core/policy_execution/` | The kind `board-steer`, its rules, and the author `host` | Changed, then `npm run sync-core` |
| `priority-dev/hosts/durable/policy_source/` | Adds the `board-steer` rule to a policy file that lacks it | Changed |
| `priority-dev/hosts/durable/board_wake/` | Sends the fixed steer to each named lead | Changed |
| `priority-dev/hosts/durable/waiting_lead/` | The stored waiting state, and the Allow press | New |
| `priority-dev/hosts/durable/engineer_channels/` and `attention_notification/` | Shows and runs the press | Changed |

Flow: outbox entry → fixed text → steer gate → ALLOW sends, ASK opens an item,
DENY drops.

## Epic E8: board-first prompts

| Path | Change | Kind |
|---|---|---|
| `priority-dev/hosts/durable/team_lead_board/` | Each ok result names the board members | Changed |
| `priority-dev/team_lead_extension/priority-board.ts` | A prompt section for the lead only | Changed |
| `priority-dev/hosts/durable/team_lead_oversight/oversight_host.ts` | Board text for the orchestrator | Changed |

## Epic E6: board view

| Path | Change | Kind |
|---|---|---|
| `priority-dev/hosts/durable/board_view/` | Thread list and thread of the boards, redacted | New |
| `priority-dev/hosts/durable/engineer_channels/web_gateway.ts` | `GET /api/board` and `GET /api/board/thread/<id>` | Changed |
| `priority-dev/hosts/durable/engineer_channels/web_page/` | The tab `Board` | Changed |
