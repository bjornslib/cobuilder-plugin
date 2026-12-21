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
