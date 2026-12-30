# priority.dev

priority.dev reads each stop of a coding session and tells you what the session
needs from you. A DSPy interpreter reads the transcript and gives one Reading: a
short digest, a priority, a status, and the proposed next steps.

This folder holds two things that use this interpreter:

- **The reader for your own session.** It runs in Claude Code, Pi, and OMP. It
  shows each Reading as a card in a side pane. You choose the steps, and only
  your own message goes back to the agent. The reader sends nothing to the
  session without your press.
- **The live host.** An orchestrator directs team leads (coding agents) for
  you. It reads each stop of a team lead and can steer the team lead without a
  press, within a policy. You use it from a web page and from Telegram. See
  [The live host](#the-live-host).

![The parts of the live host and what they talk to](docs/diagrams/host-runtime.svg)

## Parts

| Path | Job |
|---|---|
| `src/priority/` | The `priority` CLI: transcript adapters, the stop brief, the interpreter, and `priority read` |
| `probes/programs/` | Saved interpreter programs. D1 is `gepa-armC3s-seeded-budget5-seed7.json` |
| `program-scores.json` | The score of each program for each dialect. It sets `score_holds` on a Reading |
| `core/` | The TypeScript core that all hosts share: the card view, the draft text, and the reader queue |
| `hosts/claude-code/` | The Claude Code plugin `cobuilder-priority` |
| `hosts/pi/` | One package for Pi and OMP: the pane, the question card, and the `priority_read` tool |
| `hosts/durable/` | The live host: the orchestrator, the team leads, the web page, Telegram, and the day report |
| `agents/` | The role prompts of the orchestrator and the team lead |
| `team_lead_extension/` | The Pi extension of a team lead. It adds the `board` and `raise_blocker` tools |
| `scenarios/` | Goals with expected results, for scenario runs of the live host |
| `tools/` | Scripts for the Lightning studio, `add-secret.sh` for the secret vault, the core sync, and helpers for labels and design pages |
| `probes/host-probe/` | The host probe and its record of the Pi and OMP facts |
| `docs/` | The design documents |

## Requirements

- [uv](https://docs.astral.sh/uv/) on the path. Each host runs the CLI with `uv run`.
- Python 3.11 or later. uv installs it if it is missing.
- A model key for the interpreter.
- Node and npm to run the live host and the TypeScript tests.

The sections 1 to 5 and "Use" set up the reader for your own session.

![The reader in Claude Code, Pi, and OMP](docs/diagrams/reader-flow.svg)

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
the Reading as JSON. It draws no pane. The next brief of the session leaves the
call out.

### tmux

Pi and OMP need extended keys for `alt` shortcuts inside tmux. Set it before
you start the host:

```sh
tmux set -g extended-keys on
```

## The live host

You talk to one orchestrator. It starts a team lead for each goal. Each team
lead is a Pi session in its own job folder, in a sandbox. When a team lead
stops, the host reads the stop, and the orchestrator steers the team lead. A
steer gate and a policy file control what the orchestrator sends without you.

![One stop of a team lead, from arrival to steer, item, or done](docs/diagrams/stop-to-steer.svg)

### Open the page

The host runs on a Lightning studio. On your laptop, run this from the
`priority-dev` folder:

```sh
tools/machines/lightning_studio/open.sh
```

It starts the studio if necessary, opens an ssh tunnel, and prints the address
with the page token. Ctrl-C closes the tunnel. The team leads continue to work
when your laptop is closed. [`CLAUDE.md`](CLAUDE.md) holds the studio
operations: deploy, the idle guard, `host.env`, and the keys.

### Start a job

Write the goal to the orchestrator, in the Conversation pane of the page or on
Telegram.

- **Repository.** Name it as `repo:owner/name` or as a GitHub link. The team
  lead gets its own clone and the GitHub token.
- **Secret.** First put it in the vault on the machine of the team leads with
  `tools/add-secret.sh NAME`. Then write `secret:NAME` in your message. Never
  write the value.
- **Missing name.** If your message does not name a repository or a secret that
  the start needs, the start waits for your press.

### Goal messages and the done check

A goal message starts with `Goal:`. One line can start with `Check:` and name a
command:

```
Goal: add a --json flag to the report command in repo:owner/name
Check: npm test
```

A check needs a repository job. After a stop that reads done, the host runs the
command in a sandbox with no secrets. It runs the command on the committed work,
with the test and script files of the base commit. The job is met only when the
command exits with 0. The page shows `Check: met` or `Check: not met` on the
team lead, and `Test files changed` when the team lead changed such files.

### Team files

A team file is a JSON or YAML file that describes one job. Press
**Start from a team file…** on the page, read the card, and press
**Start this job**. Loading a file starts nothing.

```yaml
version: 1
name: report-flag
goal: Add a --json flag to the report command.
description: Optional.
repo: owner/name          # optional
secrets: [MY_API_KEY]     # optional, names only
teamLead:                 # optional model of this team lead
  provider: openrouter
  model: deepseek/deepseek-v4-pro-0813
```

No other field is allowed, and the file holds at most 65,536 bytes. The `goal`
must not hold `repo:`, `secret:`, or a line that starts with `Check:`.

### What the page shows

| Tab | Content |
|---|---|
| Work | The team leads, each with its state and age, context use, and cost. The items that wait for you, the conversation with the orchestrator, and what was done without you |
| Conversations | The transcript of each conversation |
| Board | The message board of the team leads, read-only |
| Day report | Today and the six days before it |
| Settings | The models and the repository list |

The switch **Orchestrator answers for me** sets whether a reply of the
orchestrator to a team lead goes without your press.

### Items that wait for you

| Item | What you can do |
|---|---|
| Grant: a start of a team lead that needs your press | Allow or Deny |
| Steer or board post that the gate holds | Allow or Deny |
| Question of the orchestrator or of a team lead | Answer or Dismiss |
| Silent stop: a team lead is idle for 30 minutes with work open | Answer or Dismiss |
| Process ended: a team lead ended with work open | Answer or Dismiss. Dismiss ends the team lead |

### Telegram

Telegram is on when the host has a bot token and a list of allowed user ids.
The bot takes messages from those users only. It shows the answers of the
orchestrator, the items that wait, and the messages about jobs that you started
on Telegram. With `PRIORITY_TELEGRAM_USER`, the messages of every job go to
that user.

- To answer a question, send `#<number> your words`.
- To allow a grant, send the `/allow <code>` line of its message.

### Day report

Code builds the day report from the records of the host. No model writes it. It
lists what waits for you, what went without you, what the gate held back, the
jobs that report done, your decisions, the open jobs, and the team leads that
ran. Read it in the **Day report** tab. With `PRIORITY_REPORT_AT=HH:MM` in
`host.env`, the host also sends it to Telegram once a day.

### Settings and the config file

The **Settings** tab writes the config file of the host: `priority.yaml` beside
the store, or the file of `--config`. You can also edit the file.

```yaml
version: 1
models:
  orchestrator: openrouter/deepseek/deepseek-v4-pro-0813
  team_lead: openrouter/deepseek/deepseek-v4-pro-0813
  sub_agent: openrouter/z-ai/glm-5.4
repos:                    # a task can name these repositories only
  - owner/name
repo_access:              # secrets that each repository gets
  owner/name: [MY_API_KEY]
```

An empty `repos` list limits nothing. A repository in `repo_access` counts as
listed. A new orchestrator model applies at the next host start. New team lead
and sub agent models apply to new team leads.

## Models of the live host

The host uses a model for the orchestrator, the inspector, the stop reader, and
the team lead. For each one, the first source that gives a value wins:

1. The config file. It sets the orchestrator, the team lead, and the sub agents
   only. A team file with `teamLead` wins over it for its job.
2. A command line flag of `web_page_host.ts`: `--model`, `--inspector-model`, or
   `--pi-arg` for the team lead.
3. A `PRIORITY_..._MODEL` variable in the environment of the host machine.
4. The same variable in `~/priority-dev-vision/.env` on the machine of the team
   leads.
5. The default, an OpenRouter model.

`hosts/durable/host.env.example` lists the variables and the key that each
provider needs.

## Test

```sh
cd /path/to/priority-dev
uv run pytest tests -q                       # Python
npm install --legacy-peer-deps --no-save --no-package-lock
npm test                                     # every TypeScript workspace, with the live host
claude plugin test hosts/claude-code         # Claude Code plugin
```

After a change in `core/`, run `npm run sync-core`. A test fails when a host
copy of the core differs from `core/`.

## Design

The diagrams in `docs/diagrams/` show the shipped system. The documents in
`docs/design/` record the v0.1 design: start with `design-overview.md`, then
`v0.1-scope.md` and `components.md`. `docs/role-models.md` lists the projects
the design borrows from.
