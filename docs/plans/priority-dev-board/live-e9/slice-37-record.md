# Slice 37 record: an idle studio stops itself

Run on 2026-12-27 with commit 7575ea1b. The studio is `agencheck-voice`
(teamspace `language-model`). Times are UTC.

## Setup

`state/host.env` got these test settings, with the real NVIDIA model
`nvidia/nvidia/nemotron-3.5-super-vl-120b-a12b` for each role and the Telegram
stand-in `serve_fake_telegram.ts`:

```
PRIORITY_AWAKE_AFTER_WORK_MINUTES=3
PRIORITY_AWAKE_WAITING_MINUTES=3
PRIORITY_GUARD_BEAT_SECONDS=120
PRIORITY_GUARD_UPTIME_SECONDS=120        (600 in run 2)
PRIORITY_GUARD_PAUSE_SECONDS=20
```

After `deploy.sh`, the studio ran the tmux sessions `priority-host` and
`priority-guard`, and `tmux show-environment -g LIGHTNING_TEAMSPACE` gave
`language-model`. The host ran with `--beat state/beat
--awake-after-work-minutes 3 --awake-while-waiting-minutes 3`.

An observer in a third tmux session wrote one line each 20 s. It calls the
checks of `machine.sh` and reads the age of the beat file. A tmux session is not
use of the studio. Status reads came from the laptop with `lightning studio
get`, which opens no connection to the studio.

## Run 1: a lead turn, an ssh program, and a browser tab

20:27:26, request `e37-start-1`: team lead `e9-37` runs `sleep 420`. From
20:28:33 to 20:43:36 the laptop ran `ssh lightning 'sleep 900'`.

```
20:27:44 beat_age=42   ssh=yes editor=yes containers=no lead_sleep=1
20:34:46 beat_age=44   ssh=yes editor=yes containers=no lead_sleep=0
20:40:08 beat_age=126  ssh=yes editor=yes containers=no lead_sleep=0
20:43:49 beat_age=347  ssh=no  editor=yes containers=no lead_sleep=0
20:59:34 beat_age=1292 ssh=no  editor=yes containers=no lead_sleep=0
```

The last beat was at 20:38:02, three minutes after the lead ended. The studio
was still running at 20:59:35. The holder was the browser editor: a client
connected at 20:04:53 (code-server log), and its heartbeat stayed current. A
browser tab of the studio does this, so the guard is right to stay up.

## Run 2: the whole sequence with no editor

The studio started again from the command line. No editor client connected
(`{"status":"expired","lastHeartbeat":0}`). When the check of that start ended,
the beat was old and nothing used the studio, and it stopped by itself:

```
21:07:34 stopping reason=USER_STOP_WORKLOAD_REASON_REQUESTED_BY_USER stopped_at=2026-12-27T21:07:28Z
```

It started again. 21:13:21, request `e37-start-3`: team lead `e9-37c` runs
`sleep 180`. 21:14:14 the beat was 5 s old. 21:14:41 the last ssh command ended.

```
21:14:54 beat_age=45  ssh=no editor=no containers=no
21:22:16 beat_age=127 ssh=no editor=no containers=no
21:22:57 beat_age=168 ssh=no editor=no containers=no
```

Status from the laptop:

```
21:22:47 running
21:23:20 stopping reason=USER_STOP_WORKLOAD_REASON_REQUESTED_BY_USER stopped_at=2026-12-27T21:22:55Z
```

The last beat was at 21:20:09, three minutes after the lead ended. After the next
start, the lead was `done`, its `done.txt` was there, and the messages were in
`GET /api/state`.

## Run 3: the beat alone holds the studio

21:34:16, request `e37-start-4`: team lead `e9-37d` runs `sleep 420`. 21:35:37
the last ssh command ended. The uptime limit of 120 s had passed.

```
21:35:50 up=289 beat_age=38 ssh=no editor=no containers=no lead_sleep=1
21:38:10 up=430 beat_age=58 ssh=no editor=yes containers=no lead_sleep=1
```

From 21:35:37 to 21:38:10 only the beat held the studio, with the lead at work.
At 21:38:10 the browser tab connected again.

## Run 4: an ssh program alone holds the studio

To take the browser tab out, `PRIORITY_GUARD_EDITOR_IDLE_SECONDS=0` went into
`host.env` and the guard session started again. The observer kept the default of
600 s, so it still shows `editor=yes`. The beat was old since 21:47 and the
uptime limit had passed. The one holder was `ssh lightning 'sleep 240'`, from
22:02:14 to 22:06:14.

```
22:05:56 running
22:06:02 up=2101 beat_age=1250 ssh=yes editor=yes containers=no
22:06:28 ssh connection closed
22:06:31 running
22:06:50 stopping reason=USER_STOP_WORKLOAD_REASON_REQUESTED_BY_USER stopped_at=2026-12-27T22:06:46Z
```

## Not run

The limits of 2 hours and 8 hours ran only with short values. A running
container was not tried. A `lead waits on the engineer` hold was not tried live.

No key or token value is in this record.

## After the runs

`state/host.env` is the earlier file again, `state/host.off` is set, and the
studio is stopped.
