# Run the board seat probe

The probe `seat_post_run.ts` runs the pinned call sequence live: two idle seats post to the board through the real Board 0.13 `board` tool, with no provider model call. A bridge model (faux provider, no network) makes one `board` tool call per input and ends the turn. `spike-record.md` holds the result.

The tests run with `cd priority-dev && npm test --workspace probes/board_seat`. They check the host accept and refusal rules, the offline path, and the run (`board_runs/seat_post_run.test.ts`).

## Run the call sequence

From `priority-dev/probes/board_seat`:

```sh
node board_runs/seat_post_run.ts [storeFile]
```

`storeFile` defaults to `/tmp/board-seat-run-<epoch-ms>.sqlite`. Node 22 strips the types, so no build step is needed. The run prints its JSON on stdout: `threadIds`, `unreadCount`, `seatAddresses`, `callTimesMs` (min, median, max), `callCount`, `authors` (the saved author of alpha, beta, and the orchestrator), and `idleSeatCall` (the model requests of one seat call on an idle seat, and whether its system prompt held the Board section).

The steps of the run:

1. Open a SQLite store and bind the board extension.
2. Create the root conversation and two ownerless seats. Enrol each seat in the board.
3. Give each seat one `help` call, which names the seat address. The two `help` calls sit outside the timed set. The first one gives `idleSeatCall`.
4. Run four rounds. Round 0: alpha posts a new channel, then beta replies, then alpha reads, then beta replies, then alpha reads. Rounds 1 to 3: alpha replies to the same thread, and the other four calls repeat. Each call is one seat call: a bridge model turn makes one `board` tool call, and the real board tool runs it.
5. The orchestrator replies to the thread with its own `board` tool call.
6. Read the saved thread and print the JSON.

A run takes about one second. It exits non-zero on a refusal, a failed turn, or a Board error.
## Run the sandboxed team lead (slice 2)

`board_runs/sandboxed_lead_run.ts` runs the board host on this Mac and one Pi 1.8.0 team lead in bubblewrap on the second machine. It needs the second machine setup of `probes/route_choice/run.md` (Pi in `~/priority-dev-vision/pi-cli`, the agent template, the `.env`, `~/.pi/agent/models.json`) and the trusted host key of `probes/remote_coding/run.md`.

```sh
LIGHTNING_TEAMSPACE=language-model lightning studio start agencheck-voice
cd priority-dev/probes/board_seat
node board_runs/sandboxed_lead_run.ts
LIGHTNING_TEAMSPACE=language-model lightning studio stop agencheck-voice
```

`PROBE_MODEL` names the team lead model as `provider/model` (default `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`). The launch passes only `<PROVIDER>_API_KEY` of the `.env` of the second machine to Pi. A run takes about three minutes. It makes a fresh run folder `~/priority-dev-vision/board-seat-slice2-<ms>` and writes `sandboxed-lead-run.log` here, over the earlier one. The script is the entry point; the other `board_runs/lead_run_*.ts` files hold its parts.

## Run the host kill (slice 3)

From `priority-dev/probes/board_seat`, with no network and no key:

```sh
node board_runs/host_kill_run.ts [dir]
```

`dir` defaults to a new temp folder; give an empty one, because each kill point makes its store in it. For each of `queued`, `before-commit`, and `after-commit`, the run starts a child host that kills itself with `SIGKILL` at that point, restarts it, makes one new call, restarts it again, and prints the call states, the post counts, and the pending outcomes. For `before-commit`, it also opens a copy of the killed store with Durable alone, to see whether the open turn runs again. A run takes a few seconds.

## Run the pending report (slice 4)

From `priority-dev/probes/board_seat`, with no network and no key:

```sh
node board_runs/pending_report_run.ts [dir]
```

`dir` defaults to a new temp folder; give an empty one. A child host dies with three open calls of two leads. For each scenario (`restart-only`, `after-restart-write`, `after-orchestrator-send`, `before-response`, `after-response`), the run copies that store, kills one more host at the named point, restarts it, makes two board calls of alpha, restarts it again, and prints the `board-pending` inputs of the orchestrator, the pending outcomes of both calls, and the stored delivery marks. A last `after-commit` scenario uses its own store: the child host dies between the Durable commit of `first` and its `done` write, and the run also prints how many times `first` is on the board.
