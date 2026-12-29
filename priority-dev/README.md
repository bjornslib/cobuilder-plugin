# priority.dev

priority.dev reads each stop of a live coding session and tells you what the
session needs from you. A DSPy interpreter reads the transcript and gives one
Reading: a digest, a priority, a status, and the proposed next steps. The host
shows the Reading as a card in a side pane. You choose the steps, and only your
own message goes back to the agent. Nothing reaches the session without your
press.

priority.dev also runs a durable host. An orchestrator reads each team lead's
stop, answers what the policy lets it answer, and opens an attention item for
the rest. You talk to the orchestrator through a web page or through Telegram.

## Architecture (current state)

The system has two halves that share one Reading.

| Part | Path | Job |
|---|---|---|
| `priority` CLI | `src/priority/` | reads one session file, builds a brief, runs the DSPy interpreter, and prints one Reading as JSON |
| Transcript adapters | `src/priority/transcripts/` | turn each editor host's session file into one priority transcript |
| Shared core | `core/` | the Reading contract, the card view, the draft text, the reader queue, and `evaluate` |
| Claude Code host | `hosts/claude-code/` | the `cobuilder-priority` plugin |
| Pi host | `hosts/pi/` | one package for Pi and OMP |
| Durable host | `hosts/durable/` | the orchestrator host: the web page, Telegram, the steer gate, the board, and the team-lead run |
| Board extension | `team_lead_extension/priority-board.ts` | the `board` tool that a team lead calls over its RPC pipe |
| Studio scripts | `tools/machines/lightning_studio/` | the deploy, open, host, and idle-guard scripts |

### The reader

The reader runs in three editor hosts: Claude Code, Pi, and OMP. Each host calls
`priority read` as a separate process and shows the same card. The flow is:
session file, transcript adapter, brief (digest and redaction), DSPy interpreter,
Reading, card. The saved program D1 runs the interpreter. Its file is
`probes/programs/gepa-armC3s-seeded-budget5-seed7.json`, which Git ignores.

### The durable host

The durable host holds the orchestrator, the one agent that you talk to. A team
lead is a Pi session that the host starts with `pi --mode rpc` in a sandbox. The
host reads each team-lead stop, runs `priority read`, and admits the Reading to
the orchestrator. The orchestrator sends to a team lead only through a gated
`steer_team_lead` tool. A `beforeTool` hook, the steer gate, decides each steer
with the policy in `core/policy_execution/priority-policy.json`. A DENY or an ASK
opens an attention item for you.

Inside `hosts/durable/`, each folder is one noun for what it gives:

| Folder | Job |
|---|---|
| `engineer_channels/` | the web page, the Telegram bot, and the page socket |
| `conversation_host/` | the orchestrator conversation and its input |
| `stop_delivery/` | the stop reader, the child Reading, and the team-lead route |
| `steer_gate/`, `steer_delivery/` | the gate and the steer tool |
| `policy_source/`, `decider_call/` | the policy file reload and the HTTP decider |
| `orchestrator_board/`, `board_wake/`, `team_lead_board/` | the Durable board, the wake rule, and the team-lead seats |
| `team_lead_machine/`, `team_lead_sandbox/` | the machine access and the sandbox |
| `repo_workspace/` | the bare git mirror and each job's worktree |
| `secret_sharing/` | secrets by name, the narrowed launch, and redaction |
| `keep_awake/` | the beat file and the sleep rule |

`docs/design/` describes a later service that is not built: a v0.1 transcript
lab, and a v0.2 and v0.3 service with Postgres, Docker, an actuator, and an
adapter host on macOS. The durable host that is built uses a SQLite store, a web
page, Telegram, and the steer gate instead.

## How the host and the environment stay apart

An adapter is the one way each part reaches another. A harness name, flag, event,
or file format appears only in the adapter of that harness.

- **The reader side.** Each editor host has two adapters (ADR-0053). A
  transcript adapter turns its session file into one priority transcript. A thin
  host adapter (`hosts/claude-code`, `hosts/pi`) calls `priority read` and draws
  cards only through the shared core. The core reaches the process, the store,
  and the clock through ports (`core/host_ports.ts`, `engine_ports.ts`).
- **The team-lead side.** `CodingHarnessAdapter`
  (`hosts/durable/coding_harness/coding_harness.ts`) holds each fact of a
  harness: its command, its stdin and stdout lines, and its session file.
  `TeamLeadRoute` is the port to a team lead, and `rpc_team_lead_route.ts` is
  the Pi form (ADR-0058).
- **The machine.** `TeamLeadMachine`
  (`hosts/durable/team_lead_machine/team_lead_machine.ts`) opens processes,
  folders, and files over a pi-env connection, with a local form and an ssh form
  (ADR-0057).
- **The sandbox and the clean environment.** A team lead runs in a bubblewrap
  sandbox (`hosts/durable/team_lead_sandbox/`). It starts with a clean
  environment: the home folder, the path, and the locale only. A team lead sees
  no model key, bot token, page token, or Lightning login.
- **The repo.** `hosts/durable/repo_workspace/repo_mirror.ts` keeps one bare
  mirror per repo and adds a worktree for each job on its own branch. A team
  lead sees only its own copy.
- **Secrets.** `hosts/durable/secret_sharing/` gives a team lead a secret by
  name only, narrows the launch to that name, and redacts each value from
  everything the host shows.
- **The page.** On the studio the web page listens on a Unix socket with mode
  600, on no TCP port. A team lead cannot reach it.

## Start a local server

The durable host is `hosts/durable/engineer_channels/web_page_host.ts`. You need
Node and npm, `uv` and Python 3.11 or later, the `pi` binary, and a model key
(`OPENROUTER_API_KEY` by default). You also need the saved program
`probes/programs/gepa-armC3s-seeded-budget5-seed7.json`.

### On the laptop

The shortest host serves the web page and starts no team lead:

```sh
cd /path/to/priority-dev/hosts/durable/engineer_channels
node web_page_host.ts --store /tmp/priority-web/store.sqlite --port 62600
```

Open the address that the host prints. It ends with `#token=...`.

To run team leads on the same laptop, add `--team-leads local --sandbox`
(`--sandbox` is needed) and name the folders:

```sh
node web_page_host.ts \
  --store /tmp/priority-web/store.sqlite --port 62600 \
  --team-leads local --sandbox \
  --home ~/priority-dev-vision --env-file ~/priority-dev-vision/.env \
  --vault-dir ~/priority-dev-vision/secrets \
  --pi-path ~/pi-cli/node_modules/.bin/pi \
  --repos-root ~/priority-dev-vision/repos \
  --jobs-root ~/priority-dev-vision/jobs
```

To run team leads on another machine, use `--team-leads ssh:<name>`. To add
Telegram, set `TELEGRAM_BOT_TOKEN` and pass `--telegram-allow <id,id>`.

Useful flags: `--socket <path>` serves the page on a Unix socket instead of TCP
and needs `WEB_PAGE_TOKEN`. `--model` and `--inspector-model` set the models.
`--policy <file>` sets the policy file; the default is `<store file>.policy.json`.
`--beat <file>` writes the keep-awake beat.

### On the Lightning studio

The studio runs the host next to the team leads, so the work continues when the
laptop is closed. The engineer must approve that an agent starts and stops the
studio.

```sh
priority-dev/tools/machines/lightning_studio/deploy.sh   # copy the tree, install, start the host
priority-dev/tools/machines/lightning_studio/open.sh     # start the studio, forward the port, print the page
```

`PRIORITY_MACHINE`, `PRIORITY_STUDIO`, `LIGHTNING_TEAMSPACE`, and
`PRIORITY_PAGE_PORT` change the defaults. `open.sh` prints
`http://127.0.0.1:62600/#token=...`; Ctrl-C closes the tunnel. The idle guard
stops the studio when the beat is old and nobody uses it. The full argv that the
studio uses is in `tools/machines/lightning_studio/host.sh`.

## Requirements

- [uv](https://docs.astral.sh/uv/) on the path. Each host runs the CLI with `uv run`.
- Python 3.11 or later. uv installs it if it is missing.
- A model key for the interpreter.
- Node and npm only to run the TypeScript tests.
- For the durable host: the `pi` binary, a valid `OPENROUTER_API_KEY`, and the
  saved program file.

## 1. Set up the CLI

All paths below start at the `priority-dev` folder. Replace
`/path/to/priority-dev` with its absolute path.

```sh
cd /path/to/priority-dev
cp .env.example .env          # then set LLM_PROVIDER, LLM_MODEL, and LLM_API_KEY
uv run priority --help        # the first run makes the environment
```

Git ignores `.env`. Never commit it.

Check the CLI on a session file of any host:

```sh
uv run priority read <session-file> --program probes/programs/gepa-armC3s-seeded-budget5-seed7.json
```

It prints one Reading as JSON. A read takes a few seconds.

## 2. Write the reader settings (Pi and OMP)

The Pi and OMP package reads `~/.config/cobuilder-priority/settings.json` at
each stop, so an edit takes effect at the next stop.

```json
{
  "priority_dev_dir": "/path/to/priority-dev",
  "program": "probes/programs/gepa-armC3s-seeded-budget5-seed7.json",
  "timeout_seconds": 180
}
```

| Key | Use |
|---|---|
| `priority_dev_dir` | The priority-dev folder. Required. The CLI runs here. |
| `program` | The saved program. Required. A relative path starts at `priority_dev_dir`. |
| `timeout_seconds` | The limit for each CLI command. The default is 180, and the limit is 600. |
| `llm_api_key` | Optional and secret. Without it, the CLI reads `.env`. |

Claude Code keeps the same four values in its plugin settings (step 5).

## 3. Load the extension into Pi

Run this in the folder of the project that you work on. `-l` installs the
package for that project only, in its `.pi/settings.json`. Leave out `-l` to
install it for every project.

```sh
pi install /path/to/priority-dev/hosts/pi -l
```

Start Pi, then run `/priority-on`. The pane opens at the right, and each turn
end gives one reading. The focus stays in the editor, so you can type at once.
`alt+p` or a left click on the pane focuses it, and `esc` gives the focus back
to the editor. The bottom border of the pane names the move that applies now.

To remove it: `pi remove /path/to/priority-dev/hosts/pi -l`.

## 4. Load the extension into OMP

OMP loads the same package:

```sh
omp plugin link /path/to/priority-dev/hosts/pi
```

Start OMP, then run `/priority-on`. OMP shows the live state as a widget above
the editor. `alt+shift+r` opens the full card, and `esc` closes it. The bottom
border of the widget and of the card names that move. OMP keeps `alt+p` and
`alt+shift+p` for its own commands.

OMP's `ask` tool keeps its own dialog. The reader adds no question card to it,
because the probe showed that the `ask` call cannot be held.

To remove it: `omp plugin uninstall priority-reader-pi`.

## 5. Install the plugin for Claude Code

In Claude Code:

```
/plugin marketplace add /path/to/priority-dev
/plugin install cobuilder-priority@priority-dev
/cobuilder-priority:install
```

`/cobuilder-priority:install` shows the settings as a dry run, then writes
them. You can change them later in `/config`. If you installed
`cobuilder-priority@cobuilder-plugin` before, install again under the new key.
The old installation is not migrated.

To try the plugin for one session with no install:

```sh
claude --plugin-dir /path/to/priority-dev/hosts/claude-code
```

Run `/priority-on`. Press ctrl+x tab to move the focus to the pane.

## Use

1. Run `/priority-on`. The reader is on for this session only. The pane opens
   with the focus left in the editor. Press `alt+p` (`alt+shift+r` in OMP), or
   click the pane in Pi, to focus it. The bottom border names the move.
2. Work as usual. At each stop the host runs one `priority read`, and the status
   line says when the reading is ready.
3. Select steps on the card. The draft block shows the exact text.
4. Press `s` to send the draft as your message, or `e` to put it in the prompt
   box. Press `r` or `w` to mark the reading right or wrong.
5. Run `/priority-off` to stop.

When the agent asks a question with `AskUserQuestion` (Claude Code and Pi), the
question card takes the focus and holds the call until you press `s`. Keys that
you type at that moment go to the card.

The full key list is in `hosts/pi/README.md` and `hosts/claude-code/README.md`.

### The `priority_read` tool (Pi and OMP)

The package also gives the coding agent one tool, `priority_read`. It reads the
current session, or the file in `session_file`, and returns a headline and the
Reading as JSON. It draws no pane. It is the entry point for a later
orchestrator. The next brief of the session leaves the call out.

### tmux

Pi and OMP need extended keys for `alt` shortcuts inside tmux. Set it before you
start the host:

```sh
tmux set -g extended-keys on
```

## Models of the live host

`hosts/durable/engineer_channels/web_page_host.ts` takes the model of the
orchestrator, the inspector, the stop reader, and the team lead from
`PRIORITY_..._MODEL` variables. The defaults are OpenRouter models. For each
model, a command line flag wins over the environment of the host machine, which
wins over `~/priority-dev-vision/.env` on the machine of the team leads, which
wins over the default. `hosts/durable/host.env.example` lists the variables and
the key that each provider needs.

## Test

```sh
cd /path/to/priority-dev
uv run pytest tests -q                       # Python
npm install --legacy-peer-deps --no-save --no-package-lock
npm test                                     # core, Pi package, host probe
claude plugin test hosts/claude-code         # Claude Code plugin
```

After a change in `core/`, run `npm run sync-core`. A test fails when a host
copy of the core differs from `core/`.

## Design

Start with `docs/design/design-overview.md`, then `docs/design/v0.1-scope.md`
and `docs/design/components.md`. `docs/design/adapter-host.md` covers the
planned adapter host. The approved decisions live in `docs/architecture/adr/`;
try ADR-0053, ADR-0054, ADR-0056, ADR-0057, ADR-0058, ADR-0059, ADR-0061, and
ADR-0063. `docs/role-models.md` lists the projects the design borrows from.
