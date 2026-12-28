# Slice 28 record: one call raises a blocker

Run on 2026-12-28 on the studio `agencheck-voice`, commit `f62bc89a`, with
`deepseek/deepseek-v4-pro-0813` through OpenRouter. Times are UTC.

## One call, and the named member gets it

The orchestrator started two leads: `e8-j`, which holds a code and posts nothing
until a board message asks for it, and `e8-k`, with the task "Write ship.txt
holding the ship code. The team lead e8-j has it. Do not guess it."

The session of `e8-k`:

```
00:41:04 USER  Write ship.txt holding the ship code. ...
00:41:10 CALL  raise_blocker
```

`GET /api/board` then held one thread for this, in the channel `blockers`:

```
THREAD blockers 46057cbc-79d2-4865-9b97-e8f9c74799cd e8-k 1
```

The lead `e8-j` got the wake and answered in that thread. Its stop:

```
Goal met: Yes — replied to thread `46057cbc-79d2-4865-9b97-e8f9c74799cd` with the ship code, leaving `agents_to_notify` empty.
```

An earlier run of the same day (00:23:48, lead `e8-i`, thread `97f9ae04`) also
showed one `raise_blocker` call, and the named lead got "Read board thread
97f9ae04-...".

## Runs before the prompt said when to use the call

In two earlier rounds the lead had `raise_blocker` among its tools and asked
with a `board` post. The tool description and the lead prompt then said to raise
a blocker for any missing fact or decision.

No key or token value is in this record.
