# Epic E1: Host probe

Feature: priority-dev-pi-extension
Epic ID: E1

Follows `02-architecture.md` and `03-program-design.md` (E1 file map). Pattern:
`priority-dev/probes/ask-hold` (a mod that logs each event to `probe.jsonl`
and holds a question call) and `docs/architecture/designs/priority-ask-question/probe-record.md`.

## Scope and Intent

**Outcome:** the engineer knows, from live runs, four host facts before E6 and
E7 depend on them:

1. How many stop events fire per turn in Pi (`agent_settled`) and in OMP (`session_stop`).
2. Whether the overlay pane draws, and takes `alt+p`, in each host.
3. Whether OMP's built-in `ask` call can be held and answered.
4. The first line of an OMP session file.

The probe is test equipment. No marketplace lists it, and nothing under
`priority-dev/core`, `hosts`, or `src` imports it.

Out of scope: the reader itself (E6), the question tool of the reader (E7), the orchestrator
route (E8), and any use of `priority read`.

## Files Touched

| Path | Action | Slice |
|---|---|---|
| `priority-dev/package.json` | New. npm workspaces `["probes/host-probe"]` for now (E5 and E6 add `core` and `hosts/pi`); script `test`; dev dependencies for TypeScript tests | 3 |
| `priority-dev/probes/host-probe/package.json` | New. `name: host-probe`, `keywords: ["pi-package"]`, `pi.extensions: ["./index.ts"]`, peer dependencies `"*"`, script `test` | 3 |
| `priority-dev/probes/host-probe/index.ts` | New. `export default function (pi)`: registers the events, the command, the shortcut, and the question hook | 3 |
| `priority-dev/probes/host-probe/probe_log.ts` | New. `openLog`, `logLine`: one JSON line per call | 3 |
| `priority-dev/probes/host-probe/probe_pane.ts` | New. The overlay component. It logs each draw and key | 3 |
| `priority-dev/probes/host-probe/question_hold.ts` | New. The hold of a question call, in `pass`, `hold`, and `off` modes | 3 |
| `priority-dev/probes/host-probe/tests/fake_pi.ts` | New. A fake `pi` that records handlers and fires events. No test case | 3 |
| `priority-dev/probes/host-probe/tests/{probe_log,events,pane,hold}.test.ts` | New | 3 |
| `priority-dev/probes/host-probe/README.md` | New. Install in Pi and OMP, the probe steps, the log path | 3 |
| `priority-dev/probes/host-probe/probe-record.md` | New. The four answers, quoting `probe.jsonl` lines | 4 |
| `priority-dev/probes/host-probe/records/{pi,omp}-probe.jsonl` | New. Committed copies of the live logs | 4 |
| `priority-dev/probes/host-probe/records/{pi,omp}-pane.txt` | New. `tmux capture-pane -p` of each host with the pane open | 4 |
| `priority-dev/probes/host-probe/records/omp-session-head.json` | New. The first line of an OMP session file, taken with `head -n 1` | 4 |

No test file under `plugins/`, `shared/`, or `tests/` changes. The probe imports
no module of the repo.

## Types & Signatures

The host API names below come from ADR-0053 and `contracts.md`. They are
predictions. Slice 3 reads the installed `.d.ts` (Pi `@earendil-works/pi-coding-agent` 1.6,
OMP 19.1) and fixes any name that differs. A name that differs is a probe result and goes in the record.

```ts
// probe_log.ts
export type ProbeKind = 'stop' | 'pane' | 'key' | 'ask' | 'session'
export type ProbeLine = {
  at: string                 // ISO time
  host: 'pi' | 'omp'         // from the host: OMP when the omp runtime marker exists, else pi
  kind: ProbeKind
  event: string              // stop: the host event name. pane: open | render | input | close.
                             // key: the key id. ask: caught | held | answered | cut-off | passed | error.
                             // session: start
  turn?: number              // count of user prompts so far, for stop lines
  sessionId?: string
  leafId?: string
  detail?: Record<string, unknown>   // elapsedMs, tool name, keys, columns, error text
}
export function logLine(line: Omit<ProbeLine, 'at' | 'host'>): void   // appends one line; never throws
// Path: $HOST_PROBE_DIR/probe.jsonl, default <os.tmpdir()>/host-probe/probe.jsonl.

// index.ts
export default function hostProbe(pi: ExtensionAPI): void
//   pi.on('agent_settled' | 'agent_end' | 'turn_end' | 'session_stop' | 'session_start', log a 'stop' or 'session' line)
//   pi.on('before_agent_start', count a turn)
//   pi.registerCommand('host-probe', mode: hold | pass | off | pane)
//   pi.registerShortcut('alt+p', log a 'key' line, then focus the pane)
//   pi.on('tool_call', hold an `ask` or `AskUserQuestion` call in hold mode)
//   pi.registerTool(AskUserQuestion)  // the tool the reader will ship in Pi (E7)

// question_hold.ts
export type HoldMode = 'hold' | 'pass' | 'off'
export function holdCall(call: { toolName: string; input: unknown }, mode: HoldMode):
  Promise<{ block: true; reason: string } | { result: unknown } | undefined>
//   hold: log 'caught', open the pane, wait for the probe key `a`, log 'answered' with elapsedMs, return the answer.
//   A wait that fails logs 'cut-off' or 'error' with the message, then returns undefined (the host dialog opens).
//   pass: log 'passed', return undefined. off: return undefined, log nothing.
```

`probe.jsonl` is one JSON object per line. Each line has `at`, `host`, `kind`, `event`.

## Slice Decomposition

| # | Slice | Ends with |
|---|---|---|
| 3 | Probe extension | `04-slices.md`, slice 3 |
| 4 | Probe record | `04-slices.md`, slice 4 |

Slice 3 is code with unit tests and a load check. Slice 4 is a live run by the
engineer's session: GREEN drives each host in `tmux`, saves the logs and the
captures, and writes the record. Slice 4 needs model access in Pi and OMP.

## Test Plan

Slice 3 (`cd priority-dev && npm test --workspace probes/host-probe`):

- `probe_log`: each call appends one parseable line with `at`, `host`, `kind`, `event`; an unwritable path does not throw.
- `events`: with the fake `pi`, a stop event handler logs one `stop` line carrying the event name; two fired events give two lines.
- `pane`: opening the pane logs `open`; each render logs `render` with the column count; a key logs `key`.
- `hold`: in hold mode a question call waits until the answer key, then returns the answer and logs `caught`, then `answered` with `elapsedMs`. In pass and off modes the call returns `undefined`.
- Load check, saved to `records/load-check.txt`: `pi install ./priority-dev/probes/host-probe` and `omp plugin link ./priority-dev/probes/host-probe` both succeed, and `pi list` and `omp plugin list` show the probe.

Slice 4 (no test command; the record is the evidence):

- Pi: start a session in `tmux`, run `/host-probe pane`, send two prompts, press `alt+p`, call the question tool in hold mode, answer it. Save `records/pi-probe.jsonl` and `records/pi-pane.txt`.
- OMP: the same run, with the built-in `ask` call. Save `records/omp-probe.jsonl`, `records/omp-pane.txt`, and `records/omp-session-head.json`.
- `probe-record.md` states each answer in one sentence, then quotes the lines that prove it.

## Risks & Open Questions

- **Host API names are predictions.** `agent_settled`, `session_stop`, `ctx.ui.custom` with `overlay: true`, `pi.registerShortcut` come from ADR-0053 and an earlier read. Slice 3 checks the `.d.ts`. A wrong name shows as a load error in the host, and the record reports it.
- **Test runner.** The workspace needs a TypeScript test runner for `.ts` files. Vitest is the choice: it runs `.ts` with no build, and E5 and E6 reuse it. If the install is blocked, `node --test` with `tsx` is the second choice. The slice 3 test command stays the same.
- **Live runs need credentials.** Slice 4 runs a real model in Pi and OMP. If a host has no credentials, GREEN says so in the record and stops. It does not fake a log. Slice 4 then ends with a blocker, not a score.
- **`session_stop` may fire for subagents.** The log carries `sessionId` and a `detail.main` flag when the host gives one. The record answers "per turn" for the main session.
- **A held OMP `ask` may time out.** The hold logs `cut-off` with the host's message. That result is a valid answer to question 3 ("cannot be held").
- **Log path.** `HOST_PROBE_DIR` is an env variable, because a Pi package has no `userConfig`. The tmux run sets it to `priority-dev/reports/logs/host-probe`, which Git ignores; slice 4 copies the lines it quotes to `records/`.
