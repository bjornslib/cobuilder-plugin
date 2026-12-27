# Slice 32 record: a beat file holds the studio awake

Date: 2026-12-27. Studio `agencheck-voice`, machine `cpu-4`, auto-sleep on, 600 s.
Probe: `priority-dev/probes/keep_awake_beat/`. Times are local (UTC+11); the logs
of the studio are UTC.

## Commands

```
lightning studio stop agencheck-voice        # while the probe writes
lightning studio start agencheck-voice       # then no ssh until the read
sleep 1500
lightning studio get agencheck-voice -o template='{{.status}} stopped_at={{.stopped_at}} reason={{.stop_reason}}'
```

## The beat, alone

The probe ran with the beat only. No writer and no host ran.

```
stopped: stopped 15:07:22
started 15:09:59; beat only, no contact for 25 minutes
15:34:59
running stopped_at= reason=USER_STOP_WORKLOAD_REASON_UNSPECIFIED
```

The beat log of the studio, read after that, holds 26 lines:

```
boot 2026-12-27T04:10:24Z
2026-12-27T04:10:24Z
2026-12-27T04:11:24Z
...
2026-12-27T04:33:24Z
2026-12-27T04:34:24Z
```

The control is in ADR-0057: a clean start with no connection and nothing running
slept after about 15 minutes, with the reason `AUTO_SLEEP`.

**Answer: yes.** A loop that writes a beat file each minute holds the studio
awake. The run does not show which part holds it: the file write, or a process
that runs. The design needs no answer to that, because the Durable host is the
process that writes the beat.

Two earlier runs do not prove the beat alone. In the first, a test on the laptop
opened an ssh connection inside the window. In the second, the store writer ran
beside the beat.

## The store across a stop

This is from the second run. The writer committed one row each second to a SQLite
store in WAL mode. It prints the integrity check and the row count at each start:

```
2026-12-27T03:06:04.829Z start: integrity=ok rows=0 newest=null
2026-12-27T03:10:56.909Z start: integrity=ok rows=45 newest=2026-12-27T03:06:49.889Z
2026-12-27T03:39:06.364Z start: integrity=ok rows=1455 newest=2026-12-27T03:34:28.612Z
```

Two stops happened during writes. The store was whole after each one.

The newest rows end before the stop finished. The second stop was issued at about
14:34:40 local (03:34:40Z) and returned at 14:35:50. The newest row is from
03:34:28Z, 12 seconds before. The first stop was issued at about 03:06:50Z, and
its newest row is 03:06:49Z. So a stop can lose the writes of the last seconds before it,
and each write after it begins. The cause and the exact window are not measured.

## Consequence for ADR-0057

The beat stays the way to hold the studio awake. The design does not change there.

One thing is added for slice 37: the guard ends the Durable host first and waits
before it stops the studio. Whether a wait, with or without `sync`, saves the last
records is not measured. A live run of slice 37 checks that they are there after
the next start.

## Clean-up

`~/.lightning_studio/on_start.sh` was restored from its copy, each tmux session of
the probe was ended, and `~/priority-dev-vision/beat-probe` was removed, after the
second run and again after the third.
