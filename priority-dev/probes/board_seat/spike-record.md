# Spike record: priority-dev-board

## Slice 1 — A seat posts with no model call

Date: 2026-12-22. Epic: priority-dev-board/E1. Slice 1 of 4.

Machine: `Bjorn` (`hostname`), Node v22.22.3. Probe: uncommitted, on top of base commit `47e52a5631c3d05554461796b7fb5e01fced32fe`.

## Result

PASS. The abort gate holds: an idle seat runs the real Board 0.13 `board` tool on Durable 1.8 with no provider model call. The bridge model (faux provider, no network) makes one `board` tool call per input and ends the turn. The orchestrator reads and replies with its own `board` tool call. The offline test traps global `fetch` and unsets the API keys. All 19 tests pass, in 6 files.

## Run output

`node board_runs/seat_post_run.ts`, with a fresh store in `/tmp`:

```json
{
  "threadIds": [
    "dd7e0f3a-2f1e-44a4-8836-ba91a8163d3d"
  ],
  "unreadCount": 1,
  "seatAddresses": {
    "alpha": "/root/agent-7-ef4f2798-f80d-4917-bec7-c65e43672e6e",
    "beta": "/root/agent-15-120788e3-4ae4-416c-a132-62785169918f"
  },
  "callTimesMs": {
    "min": 3.9912500000000364,
    "median": 4.804708500000004,
    "max": 14.827541999999994
  },
  "callCount": 20,
  "authors": {
    "alpha": "/root/agent-7-ef4f2798-f80d-4917-bec7-c65e43672e6e",
    "beta": "/root/agent-15-120788e3-4ae4-416c-a132-62785169918f",
    "orchestrator": "/root"
  },
  "idleSeatCall": {
    "modelRequests": 2,
    "boardSectionInSystemPrompt": true
  }
}
```

## The facts

1. **Thread id characters.** The thread id `dd7e0f3a-2f1e-44a4-8836-ba91a8163d3d` is a UUID of 36 characters. It matches the steer pattern `^[A-Za-z0-9_-]{1,64}$`.
2. **Unread count, and how the host got it.** `unreadCount: 1`. The host keeps a `last_read_message_id` for each thread of each seat. After a `read_thread` call, it takes that one thread. After a `list_threads` call, it takes the threads on the returned page. `readSavedThreads` returns the posts of a thread in saved order. The host counts the posts newer than the marker of each of those threads, and it counts all posts of a thread with no marker. It puts the sum as `unread="N"` on the bridge result block, and then moves each marker to the newest post of its thread.
3. **Authors and Board hooks of an idle seat call.** The run printed:

   ```json
   "authors": {
     "alpha": "/root/agent-7-ef4f2798-f80d-4917-bec7-c65e43672e6e",
     "beta": "/root/agent-15-120788e3-4ae4-416c-a132-62785169918f",
     "orchestrator": "/root"
   },
   "idleSeatCall": {
     "modelRequests": 2,
     "boardSectionInSystemPrompt": true
   }
   ```

   The Board extension was active on both model requests of the seat call. The `beforeRequest` hook leaves no transcript trace when there is no notice, so the Board section in the system prompt is the observed evidence.
4. **Seat address form.** `/root/agent-<conversationId>-<uuid>`. Board assigns the address at enrolment, and `help` names it. The orchestrator is `/root`.
5. **Call times of 20 seat calls.** min 3.99 ms, median 4.80 ms, max 14.83 ms. Each seat call is: submit, two bridge model steps, the real board tool, and the saved thread write.
6. **Model steps per seat call.** Two. Step 1 returns the `board` tool call. Step 2 answers after the tool result and ends the turn.
7. **Board errors.** A Board error is a tool result with `isError`, and the host returns `ok: false` with its text. `list_threads` needs a `channel_name`.

## Failures

None in the last run. Failures found and fixed during the slice:

- `harness.close()` with no context threw `Cannot read properties of undefined (reading 'abortSignal')`. The close now passes the background context.
- The bridge model held a fixed number of responses, and a later seat call returned an earlier result. Each request now queues the next step, and a call reads only the result of its own submission.
- A Board error returned `ok: true`. It now returns `ok: false`.
- One `last_read_message_id` per seat gave `unread="1"` for a read of thread A after a read of thread B, and `list_threads` counted the posts of other channels. The marker is now per thread, and only the shown threads count.
