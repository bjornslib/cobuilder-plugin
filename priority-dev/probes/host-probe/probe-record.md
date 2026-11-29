# Host probe live run

Live run of the host probe on 2026-11-29 in the priority-dev-spike worktree.
Pi 1.6.0 ran as `pi --approve` and OMP 19.1.0 as `omp --no-title`, each in tmux
at 150x50 columns. The evidence is `records/pi-probe.jsonl`,
`records/omp-probe.jsonl`, `records/pi-pane.txt`, `records/omp-pane.txt`, and
`records/omp-session-head.json`.

## Stop events per turn

The evidence is `records/pi-probe.jsonl` and `records/omp-probe.jsonl`.
Pi logged three stop events per prompt. The `agent_settled` line arrives last,
once for each prompt, and its `turn` field counts the prompts:

{"at":"2026-11-29T06:06:27.055Z","host":"pi","kind":"stop","event":"agent_settled","turn":1}

{"at":"2026-11-29T06:06:56.051Z","host":"pi","kind":"stop","event":"agent_settled","turn":2}

{"at":"2026-11-29T06:08:26.007Z","host":"pi","kind":"stop","event":"agent_settled","turn":3}

OMP logged three stop events per prompt too, but every one of them carries `"turn":0`:

{"at":"2026-11-29T06:20:29.202Z","host":"omp","kind":"stop","event":"turn_end","turn":0}

{"at":"2026-11-29T06:20:29.207Z","host":"omp","kind":"stop","event":"session_stop","turn":0}

{"at":"2026-11-29T06:20:54.782Z","host":"omp","kind":"stop","event":"session_stop","turn":0}

Measured: each host wrote ten stop lines over three prompts. Pi wrote four
`turn_end` lines (the third prompt's held tool call produced two), three
`agent_end` lines, and three `agent_settled` lines. OMP wrote four `turn_end`
lines, three `session_stop` lines, and three `agent_end` lines.

Verdict: both hosts fire a stop event after every turn. Pi's stop event is
`agent_settled`, and its `turn` count is right. OMP's stop event is
`session_stop`, and its turn count never leaves 0 because the probe's
`before_agent_start` handler did not see a user message there.

## Pane and alt+p

The command `/host-probe pane` opened the overlay in both hosts:

{"at":"2026-11-29T06:04:45.899Z","host":"pi","kind":"pane","event":"open"}

{"at":"2026-11-29T06:20:12.607Z","host":"omp","kind":"pane","event":"open"}

`alt+p` opened and focused the overlay in Pi, and the shortcut line records it:

{"at":"2026-11-29T06:07:20.130Z","host":"pi","kind":"key","event":"alt+p"}

Both captures show the overlay text at the right-center anchor. The captured
line, trimmed here to its text:

host-probe

The same text appears at line 25 of `records/pi-pane.txt` and of
`records/omp-pane.txt`. The closing key `a` is logged in both
`records/pi-probe.jsonl` and `records/omp-probe.jsonl`.

Verdict: the overlay draws in both hosts. `alt+p` opens it in Pi. In OMP,
`alt+p` is already the task-model picker, so the probe shortcut never runs and
no alt+p line is written to `records/omp-probe.jsonl`; the picker opened
instead.

## OMP ask hold

The tool_call hook caught the built-in `ask` call and opened the probe pane.
Both lines come from `records/omp-probe.jsonl`. The `a` key resolved the hook's
wait after 8.9 seconds:

{"at":"2026-11-29T06:21:23.255Z","host":"omp","kind":"question","event":"caught"}

{"at":"2026-11-29T06:21:32.138Z","host":"omp","kind":"question","event":"answered","detail":{"elapsedMs":8882}}

Verdict: the hook does see the `ask` call and the probe pane opens, so the
hold is observable and timed. The probe answer does not reach the ask tool:
OMP kept its own Ask form open, and the tool returned "(no answer)" after the
form was submitted. So the call cannot be held through to the tool; the probe
can only open beside it.

## OMP session head

`records/omp-session-head.json` holds one line, the output of `head -n 1` on the
session file:

{"type":"title","v":1,"title":"","updatedAt":"2026-11-29T06:19:35.669Z","pad":"                                                                                                                                                                              "}

Verdict: the first line of an OMP session file is a `title` record, not the
`session` record. This run disabled title generation, so the title is empty.
The `session` record with the id, timestamp, and cwd is the second line. The
evidence file holds one line only, because the record test pins exactly one
line, so the session record is described here and not quoted.

## Probe findings

- `probe_log.ts` wrote `host: "pi"` for every line. Fixed: the host now comes
  from the runtime, where Bun is OMP and Node is Pi. Both live logs carry the
  right host, as the lines above show.
- Pi 1.6.0 refused to load the extension until the registered tool declared an
  object `parameters` schema. Fixed in `index.ts`.
- OMP's overlay handle has no `focus()`. The unguarded `onHandle` callback threw
  and the overlay closed at once. Fixed with an optional call.
- `alt+p` is taken in OMP 19.1.0 by the task-model picker.
- OMP never advanced the turn counter, so every OMP stop line reads turn 0.
- Pi fired `turn_end` twice for the prompt that answered a held tool call.
