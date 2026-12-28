# Epic Technical Solution Design: E9 — Studio host

Feature: priority-dev-board
Epic ID: priority-dev-board/E9

## Scope and Intent

The team runs on the studio and works with the laptop closed. ADR-0057 decides
that.

The code also stops naming Pi and Lightning outside two places. A coding harness
is the program that runs a team lead. The team-lead machine is where the team
leads run. E9 puts an interface in front of each one. Only Pi and only a Lightning
studio get built. ADR-0058 decides the harness interface.

"Host" keeps its two older meanings here: the Durable host process, and the
reader adapters under `priority-dev/hosts/`.

## Files Touched

Paths are under `priority-dev/`.

| Path | Change |
|---|---|
| `hosts/durable/coding_harness/coding_harness.ts` | New: the adapter interface |
| `hosts/durable/coding_harness/pi/` | New: each Pi flag, RPC line, and session parser |
| `hosts/durable/team_lead_machine/` | New: the machine interface, and the ssh and local connections |
| `hosts/durable/keep_awake/` | New: the sleep rule and the beat |
| `hosts/durable/stop_delivery/` | The route loses each Pi word, and tracks a turn in progress |
| `hosts/durable/secret_sharing/team_lead_launch.{ts,sh}` | Takes the command and the agent folder variable from the adapter |
| `hosts/durable/engineer_channels/` | `--team-leads local` or `ssh:<name>`, `--home <folder>`, a press that restarts a stopped lead, and `--socket <path>` for the web page |
| `hosts/durable/secret_sharing/team_lead_launch.sh` | Slice 36: copies the `npm/` of the agent template again when the copy of a lead is not complete |
| `tools/machines/lightning_studio/host.sh` | Slice 38: serves the page on `state/web.sock`, not on a port |
| `tools/idle_guard.sh` | New: the loop that stops an idle machine |
| `tools/machines/lightning_studio/` | New: `machine.sh`, `on_start.sh`, `deploy.sh`, `open.sh` |
| `tools/studio_keepalive.sh` and its test, `tools/studio_on_start.sh` | Deleted or moved into the folder above |
| `probes/` | `secondMachinePort` and `remoteEnv` move into the product, and the probes import them |

## Types & Signatures

### Coding harness

```ts
type LeadStart = { sessionFile: string; agentDir: string; model: string; extraArgs: string[] };
type HarnessCommand = { args: string[]; agentDirVariable: string; files: { path: string; text: string }[] };

type LeadSignal =
  | { kind: "run_started" }
  | { kind: "stopped" }
  | { kind: "steer_answered"; answer: "queued" | "refused" }
  | { kind: "board_call"; callId: string; args: BoardArgs | undefined };

type SessionReader = {
  newestLeafId(text: string): string | undefined;
  lastResponse(text: string): string;
  holdsSteer(text: string, afterLeafId: string, steer: string): boolean;
  workFolder(header: string): string | undefined;
};

type CodingHarnessAdapter = {
  sessionFile(sessionDir: string, childId: string): string;
  leadCommand(start: LeadStart): HarnessCommand;
  inspectorArgs(question: string, model: string): string[];
  signalOf(line: string): LeadSignal | undefined;
  taskLine(text: string): string;
  steerLine(text: string): string;
  boardAnswerLine(callId: string, result: BridgeResult): string;
  session: SessionReader;
};
```

Each member has a caller today. `TeamLeadRoute` stays the port to the team leads,
and the adapter sits behind its RPC form. E8 adds `rolePrompt` to `LeadStart`,
and the Pi adapter returns it as a file beside the extension.

A second harness supplies one adapter, a `priority read` dialect for its session
file, and an extension that gives the tools `board` and `raise_blocker`.

### Team-lead machine

```ts
type LeadProcess = { write(text: string): void; closeStdin(): void; close(): void; exited: Promise<number> };

type TeamLeadMachine = {
  ports: ProcessPort; // core/host_ports.ts
  open(o: { cwd: string; argv: readonly string[]; onStdout(bytes: Uint8Array): void }): Promise<LeadProcess>;
  makeFolder(path: string): Promise<void>; // throws on failure
  folder: string;
};

function machineOver(connection: Connection, folder: string): TeamLeadMachine;
function sshConnectionTo(o: { host: string; knownHostsFile: string }): Connection;
function localConnection(o: { home: string; path: string; locale: string }): Connection;
```

`localConnection` starts the pi-env daemon through `env -i`. Without that, a team
lead gets each variable of the Durable host.

The limits of 2 hours and 8 hours are settings of the Durable host, so a live run
can use short ones.

### Stay awake, and stop

```ts
type WorkSigns = { turnRunning: boolean; orchestratorBusy: boolean; newestWaitSince?: number; lastWorkAt: number };
function mustStayAwake(signs: WorkSigns, now: number): boolean;
```

The Durable host writes only the beat file, and it never names Lightning. An old
beat file means that the team does not need the machine.

`tools/idle_guard.sh` reads the age of the file and loads one machine file with
two functions:

```bash
machine_in_use   # exit 0 while somebody else uses the machine
stop_machine     # stops it
```

An always-on server needs no guard. Another cloud supplies these two functions and
a start hook.

### What stays concrete

The orchestrator on Pi Durable, pi-env, bubblewrap, and the runner of the
scenarios. The launch script stays one script, because it guards the secrets. A
stored team lead record gets no harness field until there is a second harness.

## Slice Decomposition

| # | Slice | Needs |
|---|---|---|
| 32 | Spike: the beat file keeps the studio awake | none |
| 33 | Team leads run on the machine of the host | 32 |
| 34 | A second harness needs no change to the route | 33 |
| 35 | The team starts with the studio | 33 |
| 36 | An answer wakes a stopped lead | 33 |
| 37 | An idle studio stops itself | 34, 35 |
| 38 | One command opens the page from the laptop | 36, 37 |

If slice 32 fails, the way to hold a studio awake comes back to the engineer. The
two interfaces stay as they are.

Two risks, found by reading the code after slice 35, add to two slices.

- **Slice 36, packages.** A restart never copies the agent template again, and a
  studio stop can remove `node_modules`. The launch script copies the `npm/` of the
  template again when the copy of a lead has no `node_modules/.package-lock.json`.
  It copies, and it runs no `npm` command, because the lead can edit its own
  `package.json`.
- **Slice 38, page port.** A team lead shares the network of the studio. A stop
  of the host closes the port while team leads still run, so a lead could take the
  port and get the page token. A lead does not outlive a host crash, because
  `bwrap --die-with-parent` ends it. The host serves the page on a Unix socket in
  `state/`, which no sandbox mounts, and `open.sh` forwards to it with `ssh -L`.
  A laptop host keeps its TCP port. If the studio disk refuses a socket, the
  socket goes in a mode 700 folder under `/tmp`, and each sandbox has its own
  `/tmp`.

## Test Plan

- One contract test of the machine runs on a fake and on a real local daemon:
  output, exit code, timeout, a folder that fails, and the clean environment.
- The route tests run with Pi and with a scripted adapter that has other line
  names, another session format, and another steer reply.
- A source test finds no Pi flag or event name outside `coding_harness/pi/` in the
  route and the launch, and no Lightning name in the Durable host outside
  `scenario_run/`.
- The guard test loads a fake machine file, so it needs no Lightning and no ssh.
- Slice 36: the real launch script starts a lead twice, with the `node_modules`
  of its copy removed, linked, or complete.
- Slice 38: the host answers on the socket, mode 600, and on no TCP port. On the
  studio, a sandboxed lead fails to connect to the socket.
- The live runs of slices 32, 33, 35, 36, 37, and 38 on the studio.

## Risks & Open Questions

- Only Pi is real, so the harness interface can fit Pi too closely. The RPC docs
  of OMP name the stop `session_settled`, not `agent_settled`. So each harness
  needs its own `signalOf`. No run with OMP checks this.
- Slice 34 moves working stop and steer code. It changes no behaviour, and the
  route tests and one live run check that.
- A sub agent can still work after its lead stops, with no signal. The 2 hour
  rule covers short cases only.
