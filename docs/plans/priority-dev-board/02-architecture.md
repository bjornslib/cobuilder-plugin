# Architecture: priority-dev-board, epics E1 to E9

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

## Epic E8: agents that know their role

| Path | Change | Kind |
|---|---|---|
| `priority-dev/agents/orchestrator.md`, `team_lead.md` | The authored agent prompts | New |
| `priority-dev/team_lead_extension/priority-board.ts` | The role section and `raise_blocker`, for the lead only | Changed |
| `priority-dev/hosts/durable/secret_sharing/team_lead_launch.{ts,sh}` | Writes the role file beside the extension | Changed |
| `priority-dev/hosts/durable/team_lead_oversight/oversight_host.ts` | Builds the orchestrator instructions from its file | Changed |
| `priority-dev/hosts/durable/team_lead_board/` | The `raise_blocker` call, and who raised each thread | Changed |
| `priority-dev/hosts/durable/board_wake/` | A reply in a blocker thread wakes its raiser | Changed |

Flow: `raise_blocker` → host opens a thread and names the member → that member
wakes → its reply → fixed steer to the raiser.

## Epic E6: board view

| Path | Change | Kind |
|---|---|---|
| `priority-dev/hosts/durable/board_view/` | Thread list and thread of the boards, redacted | New |
| `priority-dev/hosts/durable/engineer_channels/web_gateway.ts` | `GET /api/board` and `GET /api/board/thread/<id>` | Changed |
| `priority-dev/hosts/durable/engineer_channels/web_page/` | The tab `Board` | Changed |

## Epic E9: the host runs on the studio

Grounded in ADR-0057, which holds the measurement and the rejected options.

### Fit

Two interfaces keep Pi and Lightning in one place each. `epic-E9-design.md` holds
their signatures, and ADR-0058 holds the harness one.

| Path | Role | Change |
|---|---|---|
| `priority-dev/hosts/durable/coding_harness/` | The adapter interface, and the Pi adapter | New |
| `priority-dev/hosts/durable/team_lead_machine/` | The machine interface, with an ssh and a local connection | New |
| `priority-dev/hosts/durable/keep_awake/` | The sleep rule, and the beat file each minute | New |
| `priority-dev/tools/idle_guard.sh` | Stops an idle machine. Runs in its own restart loop | New |
| `priority-dev/tools/machines/lightning_studio/` | The use check, the stop, and the start, deploy, and open scripts | New |
| `priority-dev/hosts/durable/engineer_channels/web_page_host.ts` | `--team-leads local` or `ssh:<name>`. Local needs `--sandbox` | Changed |
| `priority-dev/hosts/durable/stop_delivery/` | The route names no harness, and tracks a turn in progress | Changed |
| `priority-dev/hosts/durable/engineer_channels/engineer_press.ts` | A press for a stopped lead starts it again first | Changed |
| `priority-dev/tools/studio_keepalive.sh` and its test | The laptop keepalive | Deleted |

`--team-leads ssh:<name>` replaces `lightning` for test hosts on the Mac.

### Endpoints

No new endpoint.

### Data

| File on the studio | Content |
|---|---|
| `~/priority-dev-vision/state/store.sqlite` | The store of the host |
| `~/priority-dev-vision/state/page-token` | The token of the web page, mode 600 |
| `~/priority-dev-vision/state/awake` | The beat file. Its age is its one meaning |
| `~/priority-dev-vision/state/host.log` | The log of the host and the guard |

The store starts empty.

### Flow

```mermaid
flowchart TD
  S[Studio starts] --> H[on_start.sh: host and guard]
  H --> A[coding-harness adapter: Pi]
  A --> D[team-lead machine: local daemon, clean environment]
  D --> L[team leads in sandboxes]
  H --> R{sleep rule, each minute}
  R -->|stay| B[write beat file]
  R -->|done| N[write nothing]
  B --> G{guard: beat older than 5 min, studio not in use?}
  N --> G
  G -->|no| R
  G -->|yes| E[end host, then stop the studio]
```

From the laptop, one command starts the studio, waits for the host, opens an ssh
tunnel, and prints the address of the web page. On the studio the page is a Unix
socket in the state folder, and the tunnel forwards a laptop port to it, so no
team lead can take the port of the page.

### External

- Lightning CLI on the studio: `lightning studio stop`, with `LIGHTNING_TEAMSPACE`.
- `~/.lightning_studio/on_start.sh` on the studio. It runs at each start.
- `.env` on the studio: `TELEGRAM_TOKEN` and `OPENROUTER_API_KEY`, each on an
  active line.

### Checks that can change the design

- Does the studio stay awake with a host and a beat file, on a start with no
  connection? The first slice measures it before any other slice.
- Does the store stay whole across a stop and a start of the studio? Its disk is
  a network file system.
- Does the guard stop the studio after the laptop sleeps with the tunnel open?
