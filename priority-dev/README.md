# priority.dev

priority.dev reads each stop of a live coding session and tells you what the
session needs from you. A DSPy interpreter reads the transcript and gives one
Reading: a short digest, a priority, a status, and the proposed next steps.
The host shows the Reading as a card in a side pane. You choose the steps, and
only your own message goes back to the agent. Nothing reaches the session
without your press.

It runs in three hosts: Claude Code, Pi, and OMP. Every host reads with the
same command, `uv run priority read <session-file>`, and shows the same card.

## Parts

| Path | Job |
|---|---|
| `src/priority/` | The `priority` CLI: transcript adapters, the stop brief, the interpreter, and `priority read` |
| `probes/programs/` | Saved interpreter programs. D1 is `gepa-armC3s-seeded-budget5-seed7.json` |
| `program-scores.json` | The score of each program for each dialect. It sets `score_holds` on a Reading |
| `core/` | The TypeScript core that all hosts share: the card view, the draft text, and the reader queue |
| `hosts/claude-code/` | The Claude Code plugin `cobuilder-priority` |
| `hosts/pi/` | One package for Pi and OMP: the pane, the question card, and the `priority_read` tool |
| `probes/host-probe/` | The host probe and its record of the Pi and OMP facts |
| `docs/` | The design documents |

## Requirements

- [uv](https://docs.astral.sh/uv/) on the path. Each host runs the CLI with `uv run`.
- Python 3.11 or later. uv installs it if it is missing.
- A model key for the interpreter.
- Node and npm only to run the TypeScript tests.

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

1. Run `/priority-on`. The reader is on for this session only. The pane
   opens with the focus left in the editor. Press `alt+p` (`alt+shift+r` in
   OMP), or click the pane in Pi, to focus it. The bottom border names the move.
2. Work as usual. At each stop the host runs one `priority read`, and the
   status line says when the reading is ready.
3. Select steps on the card. The draft block shows the exact text.
4. Press `s` to send the draft as your message, or `e` to put it in the prompt
   box. Press `r` or `w` to mark the reading right or wrong.
5. Run `/priority-off` to stop.

When the agent asks a question with `AskUserQuestion` (Claude Code and Pi), the
question card takes the focus and holds the call until you press `s`. Keys
that you type at that moment go to the card.

The full key list is in `hosts/pi/README.md` and `hosts/claude-code/README.md`.

### The `priority_read` tool (Pi and OMP)

The package also gives the coding agent one tool, `priority_read`. It reads
the current session, or the file in `session_file`, and returns a headline and
the Reading as JSON. It draws no pane. It is the entry point for a later
orchestrator. The next brief of the session leaves the call out.

### tmux

Pi and OMP need extended keys for `alt` shortcuts inside tmux. Set it before
you start the host:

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
and `docs/design/components.md`. `docs/role-models.md` lists the projects the
design borrows from.
