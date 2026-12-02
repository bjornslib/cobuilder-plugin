# Host probe live run

Live run of the host probe on 2026-11-29 in the priority-dev-spike worktree.
Pi 1.6.0 ran as `pi --approve` and OMP 19.1.0 as `omp --no-title`, each in tmux
at 150x50 columns. The evidence is `records/pi-probe.jsonl`,
`records/omp-probe.jsonl`, `records/pi-pane.txt`, `records/omp-pane.txt`, and
`records/omp-session-head.json`.

## Stop events per turn

The evidence is `records/pi-probe.jsonl` and `records/omp-probe.jsonl`. The
probe registers four stop events. Each prompt wrote one `turn_end`, one
`agent_end`, and one `agent_settled`, except the third prompt, which wrote
`turn_end` twice. Pi's `turn` field counts the prompts:

{"at":"2026-11-29T06:06:27.055Z","host":"pi","kind":"stop","event":"agent_settled","turn":1}

{"at":"2026-11-29T06:06:56.051Z","host":"pi","kind":"stop","event":"agent_settled","turn":2}

Pi fired three stop lines for turn 1, three for turn 2, and four for turn 3
(the extra `turn_end` at `06:08:18.988` and `06:08:25.963`):

{"at":"2026-11-29T06:08:18.988Z","host":"pi","kind":"stop","event":"turn_end","turn":3}

{"at":"2026-11-29T06:08:26.007Z","host":"pi","kind":"stop","event":"agent_settled","turn":3}

Pi wrote no `session_stop` line: the host does not fire it.

OMP wrote `turn: 0` on every stop line, so the lines bind to the three prompts
by time: 3 lines at `06:20:29` (prompt 1), 3 at `06:20:54` (prompt 2), and 4 at
`06:21:35` to `06:21:39` (prompt 3, two `turn_end` lines):

{"at":"2026-11-29T06:20:29.207Z","host":"omp","kind":"stop","event":"session_stop","turn":0}

{"at":"2026-11-29T06:20:54.782Z","host":"omp","kind":"stop","event":"session_stop","turn":0}

{"at":"2026-11-29T06:21:39.769Z","host":"omp","kind":"stop","event":"session_stop","turn":0}

`session_stop` fired in OMP only for the main session: the run held one
session and no subagent, and the three `session_stop` lines match the three
prompts one for one. The probe writes `detail.main` only when the event carries
a boolean `main`, and none of the three lines does, so the log cannot tell a
subagent stop from a main-session stop; a subagent stop is not distinguished.

Measured: each host wrote ten stop lines over three prompts. Pi wrote four
`turn_end` lines, three `agent_end` lines, and three `agent_settled` lines.
OMP wrote four `turn_end` lines, three `session_stop` lines, and three
`agent_end` lines.

Verdict: both hosts fire a stop event after every turn. Pi's stop event is
`agent_settled`, and its `turn` count is right. OMP's stop event is
`session_stop`, and its turn count never leaves 0 because the probe's
`before_agent_start` handler did not see a user message there, so a reader must
bind OMP stops by time or by session, not by `turn`.

## Pane, focus, and keys

The command `/host-probe pane` opened the overlay in both hosts:

{"at":"2026-11-29T06:04:45.899Z","host":"pi","kind":"pane","event":"open"}

{"at":"2026-11-29T06:20:12.607Z","host":"omp","kind":"pane","event":"open"}

`alt+p` opened and focused the overlay in Pi, and the shortcut line records it:

{"at":"2026-11-29T06:07:20.130Z","host":"pi","kind":"key","event":"alt+p"}

Both captures show the overlay text at the right-center anchor. The captured
line, trimmed here to its text:

host-probe

The same text appears at line 25 of `records/pi-pane.txt` and of
`records/omp-pane.txt`.

The pane logs every key its `handleInput` receives to
`records/pi-probe.jsonl` and `records/omp-probe.jsonl`, and `a` closes it
through `done('a')`. Pi kept `alt+p` for the probe shortcut and `a` for the pane: the
pane received `a` four times, at `06:04:57.630`, `06:07:46.096`, `06:08:12.058`,
and `06:08:18.985`:

{"at":"2026-11-29T06:04:57.630Z","host":"pi","kind":"key","event":"a"}

OMP kept `a` for the pane and received it twice, at `06:20:15.645` and
`06:21:32.138`:

{"at":"2026-11-29T06:20:15.645Z","host":"omp","kind":"key","event":"a"}

Neither log holds a line for `esc`, `s`, or `e`: the run pressed none of them,
so none reached the pane in either host. The pane keeps no other key in this
run, and both hosts keep `alt+p` for themselves.

The overlay takes focus in Pi: the host supplies a pane handle with a `focus()`
method, the probe calls it (`onHandle(handle) { handle.focus?.() }`), and
`alt+p` opened and focused the overlay. The overlay does not take focus in OMP:
the host's handle has no `focus()` and the unguarded call threw, so the probe
calls it only when present; keys still reach the non-capturing overlay, which
is why `a` closed it both times.

Verdict: the overlay draws in both hosts, and `a` closes it in both. `alt+p`
opens it in Pi. In OMP, `alt+p` is already the task-model picker, so the probe
shortcut never runs and no alt+p line is written to `records/omp-probe.jsonl`;
the picker opened instead.

## Question holds

Both hosts ran `/host-probe hold`, and both caught the question call. The
evidence is `records/pi-probe.jsonl` and `records/omp-probe.jsonl`.

Pi caught its registered `AskUserQuestion` tool twice and both holds resolved:

{"at":"2026-11-29T06:08:04.627Z","host":"pi","kind":"question","event":"caught"}

{"at":"2026-11-29T06:08:12.059Z","host":"pi","kind":"question","event":"answered","detail":{"elapsedMs":7432}}

{"at":"2026-11-29T06:08:12.060Z","host":"pi","kind":"question","event":"caught"}

{"at":"2026-11-29T06:08:18.986Z","host":"pi","kind":"question","event":"answered","detail":{"elapsedMs":6926}}

Pi's outcome: the two holds took 7432 ms and 6926 ms, and the second catch
came 1 ms after the first answer, so the agent called the tool twice. The pane
answer reached the tool, which returned the raw key `a` rather than an option
label; `records/pi-pane.txt:41` reads `The tool returned "a"`. Pi can hold the
call, and epic E7 still has to map the pane result to a `questions[]` answer.

A second Pi run on 2026-12-03 (Pi 1.6.0, model openrouter/anthropic/claude-sonnet-4.5) held one call for more than 3 minutes before the pane answered, the length that epic E7 risk 1 asks for. The evidence is `records/pi-probe-long-hold.jsonl`:

{"at":"2026-12-02T22:44:32.533Z","host":"pi","kind":"question","event":"answered","detail":{"elapsedMs":190210}}

The answer reached the model after the long hold: `records/pi-pane-long-hold.txt` holds `The tool returned "a" last time`. Pi's tool `execute()` has no limit of its own at 190 seconds.

OMP caught the built-in `ask` call and the pane resolved the wait after 8.9
seconds:

{"at":"2026-11-29T06:21:23.255Z","host":"omp","kind":"question","event":"caught"}

{"at":"2026-11-29T06:21:32.138Z","host":"omp","kind":"question","event":"answered","detail":{"elapsedMs":8882}}

OMP's outcome: the hook sees the `ask` call and the pane opens beside it, but
the answer does not reach the tool. OMP ran its own Ask form, which returned
the host message `(no answer)` (`records/omp-pane.txt:37`), and the advisor
note records that the tool returned no selected answer, `{}`
(`records/omp-pane.txt:45`). No `cut-off` line exists because the probe never
writes one: its question events are `caught`, `answered`, `error`, and
`passed`. No `error` line exists because `holdCall` logs one only when its own
wait throws, and here the wait resolved normally; the host discarded the
returned result after the pane closed. The refusal therefore shows only as the
`(no answer)` host text, not as a log line.

The E7 consequence: `contracts.md:92` allows the built-in `ask` tool "only when
probe E1 shows the call can be held", and adds that without the hold "OMP
question stops are not supported". This run shows the call cannot be held
through to the tool, so slice 16 of epic E7 must not ship OMP question stops;
it can at most open the pane beside the host's own form.

## OMP session head

`records/omp-session-head.json` holds one line, the output of `head -n 1` on the
session file:

{"type":"title","v":1,"title":"","updatedAt":"2026-11-29T06:19:35.669Z","pad":"                                                                                                                                                                              "}

Verdict: the first line of an OMP session file is a `title` record, not the
`session` record. This run disabled title generation, so the title is empty.
The evidence file holds one line only, because the record test pins exactly one
line, so the `session` record is described here and not quoted.

## Session file path and contract conflicts

OMP names a session file as
`~/.omp/agent/sessions/<slug>/<iso>_<uuid>.jsonl`. The slug is the session cwd
with each separator replaced by `-`, the file name starts with the ISO start
time with `:` and `.` replaced by `-`, and the uuid is the session id. The probe
session this run is
`~/.omp/agent/sessions/-Documents-Windsurf-cobuilder-plugin-.claude-worktrees-priority-dev-spike/2026-11-29T06-19-35-669Z_01a225f5-7f75-7083-b9bd-c2a803718151.jsonl`.

The second line is the `session` record. It carries `version` 3, `id`
`01a225f5-7f75-7083-b9bd-c2a803718151` (the uuid in the file name), `timestamp`
`2026-11-29T06:19:35.669Z` (the ISO start time in the file name), and `cwd`
`/Users/theb/Documents/Windsurf/cobuilder-plugin/.claude/worktrees/priority-dev-spike`.
A reader must scan for the `session` record and not read line 1.

### Conflicts with `contracts.md` "Host events"

- Stop event names: the table matches. Pi fires `agent_settled` and never
  `session_stop`; OMP fires `session_stop`. The table has no row for `turn_end`
  or `agent_end`, and OMP's `turn` stays 0.
- Main session only: the table says OMP's `session_stop` is main-session only.
  The log agrees for this run, which had no subagent, and it cannot show a
  subagent stop, as the stop section states.
- Pane: the table's `ctx.ui.custom` options match (`overlay: true`,
  `right-center` anchor, `nonCapturing: true`). The table says nothing about
  focus, and the hosts differ there: only Pi supplies a `focus()` handle.
- `alt+p`: the table has no shortcut row, but the probe procedure uses `alt+p`
  (README steps 5 and OMP step 3). OMP 19.1.0 binds it to the task-model
  picker, so an OMP shortcut must use another key.
- Session record: the table gives only
  `ctx.sessionManager.getSessionFile()` as the transcript path. The file's first
  line is a `title` record, and the `session` record is second, so a reader must
  not assume the first line holds the id.
- Question-tool hold: the table gates OMP's `ask` on the hold. The hold fails
  (see the question section), so the table's fallback sentence applies and OMP
  question stops are not supported for slice 16. For Pi the table's
  `questions[]` mapping is still open: the pane returned the key `a`, not an
  option label.

### Steps run, in order

The procedure is `priority-dev/probes/host-probe/README.md:63-114`.

Pi: (1) install the package; (2) start Pi in tmux with `HOST_PROBE_DIR` set;
(3) `/host-probe pane`, check the overlay, press `a`; (4) two short prompts,
one at a time; (5) `alt+p`, check the overlay takes focus, press `a`;
(6) `/host-probe hold`; (7) ask the agent to call `AskUserQuestion`;
(8) press `a` in the probe pane; (9) `/host-probe pane` again and leave it
open; (10) detach with `Ctrl+b d`; (11) capture the screen, kill the session,
and move the log to `records/pi-probe.jsonl`.

OMP: (1) link the package; (2) start OMP in tmux with `HOST_PROBE_DIR` set;
(3) repeat the pane, two-prompt, and `alt+p` checks; (4) `/host-probe hold`;
(5) ask the agent to call the built-in `ask`; (6) press `a` in the probe pane
and record whether the hold answers the call or the host cuts it off;
(7) `/host-probe pane` again and leave it open; (8) detach with `Ctrl+b d`;
(9) capture the screen, kill the session, move the log to
`records/omp-probe.jsonl`, and save the first line of the newest session file
to `records/omp-session-head.json`; (10) remove both packages;
(11) write this record.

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
- `tests/probe_record.test.ts` is new in this slice. It pins the record's
  structure: one section per answer, each quoting lines that exist verbatim in
  the committed evidence files. The suite passes 31 tests in 5 files.
