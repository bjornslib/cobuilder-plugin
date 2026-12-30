# CLAUDE.md: priority-dev

## What priority-dev is

priority-dev has two parts. The reader runs inside Claude Code, Pi, or OMP. It
reads each stop of a coding session and shows what the engineer must do next.
The live host runs on a machine as one process. It starts team leads, gets
their stops, and asks the engineer on a web page and on Telegram.

Diagrams:

- [host-runtime.svg](docs/diagrams/host-runtime.svg): the parts of the durable
  host and what they talk to
- [stop-to-steer.svg](docs/diagrams/stop-to-steer.svg): one team lead stop, from
  arrival to steer, item, or done
- [reader-flow.svg](docs/diagrams/reader-flow.svg): the reader in Claude Code,
  Pi, and OMP

Before you edit the live host, read [hosts/durable/CLAUDE.md](hosts/durable/CLAUDE.md).

## Folder map

| Folder | Content |
|---|---|
| `src/priority/` | the Python `priority` CLI: `read`, `advance`, `brief`, `replay`, and the DSPy reading program |
| `core/` | the TypeScript shared by the hosts: cards, the reader queue, and the policy that decides a steer |
| `hosts/claude-code/` | the reader as a Claude Code plugin |
| `hosts/pi/` | the reader as a package for Pi and OMP |
| `hosts/durable/` | the live host |
| `agents/` | the role prompts of the orchestrator and of a team lead |
| `team_lead_extension/` | `priority-board.ts`, the board extension that the host puts in the agent folder of a team lead |
| `scenarios/` | the scenario files that run and replay the live host |
| `probes/` | experiments and their reports |
| `tools/` | the sync of `core/`, the idle guard, `add-secret.sh`, the studio scripts, and fixture tools |
| `tests/` | the Python tests |
| `docs/` | the diagrams, role models, and design records |

## Check commands

Run these from `priority-dev/`:

```
uv run pytest                        # Python tests
npm ci                               # install the npm workspaces
npm test                             # vitest of core, hosts/pi, hosts/durable, and the probes
claude plugin test hosts/claude-code # tests of the Claude Code plugin
npm run sync-core                    # copy core/ into hosts/claude-code and hosts/pi
```

`hosts/durable/CLAUDE.md` says how to run one test file of the host, and which
tests need a special program.

## Rules that break easily

- **Edit `core/`, then run `npm run sync-core`.** `hosts/claude-code/core/` and
  `hosts/pi/core/` are committed copies. `core/vendored_copy.test.ts` and
  `core/vendored_copy_pi.test.ts` fail when a copy differs. Never edit a copy.
- **Never import from `plugins/` or `shared/`.** priority-dev has its own
  environment.
- **The host reads files outside `hosts/durable/`.** It reads
  `agents/orchestrator.md`, `agents/team_lead.md`, and
  `team_lead_extension/priority-board.ts` as text. It puts
  `hosts/durable/orchestrator_judgement/orchestrator_instructions.md` at the
  `<!-- reply rules -->` mark of the orchestrator prompt.
- **The host code imports nothing from `probes/`.**
  `hosts/durable/no_probe_imports.test.ts` checks it.
- **`deploy.sh` needs a file that Git ignores** (see Deploy).

## The Lightning studio

The live runs of the priority-dev-vision spikes use one Lightning studio.

| Item | Value |
|---|---|
| Teamspace | `language-model` |
| Studio | `agencheck-voice` |
| SSH | `ssh lightning` (the host alias in `~/.ssh/config`) |
| CLI | `lightning` (at `~/.local/bin/lightning`) |

The engineer approves that an agent starts and stops this studio. The
approval covers this studio only.

```
lightning studio status agencheck-voice --teamspace language-model
LIGHTNING_TEAMSPACE=language-model lightning studio start agencheck-voice
LIGHTNING_TEAMSPACE=language-model lightning studio stop agencheck-voice
```

`start` and `stop` take no `--teamspace` flag, so they read the teamspace from
`LIGHTNING_TEAMSPACE`.

When `ssh lightning` says that the studio is not running, start it with the
command above, then connect again. Stop the studio when the live runs end.

### Open the page

The studio runs the host, and the laptop only opens its page. One command does
this:

```
tools/machines/lightning_studio/open.sh
```

It starts the studio when it does not run, waits for the host, forwards
`127.0.0.1:62600` of the laptop to `state/web.sock` with `ssh -L`, and prints the
address with the token. It stays in the foreground, and Ctrl-C closes the tunnel.
On the studio the page is on a Unix socket and on no TCP port, so a team lead
cannot reach it. `PRIORITY_MACHINE`, `PRIORITY_STUDIO`, `LIGHTNING_TEAMSPACE`,
and `PRIORITY_PAGE_PORT` change the defaults.

The laptop can close while the team works. For tests, a host on the laptop stays
possible, with its own TCP port (`web_page_host.ts --port`).

### Deploy

The studio runs its own priority-dev host. To send this working tree to the
studio, install it, and start the host, run:

```
tools/machines/lightning_studio/deploy.sh [--config <file>]
```

The script copies `priority-dev/` to `~/priority-dev-vision/priority-dev/`
without `.env`, `node_modules`, `.venv`, Python caches, `probes/logs/`, and
`fixtures/real/`. It deletes nothing on the studio, so a file that you remove
here stays there. It then ends the running host and runs `on_start.sh`.
`--config` copies the file to `state/priority.yaml`. Without it, the config file
of the studio stays. It needs the program file
`probes/programs/gepa-armC3s-seeded-budget5-seed7.json`, which Git ignores.
`PRIORITY_MACHINE` names another ssh host. The first deploy of a host with the
page socket deletes the old `page-token`, and the host makes a new one.

### After each start

The studio keeps its disk, but the `node_modules` folders come back empty. The
studio's `~/.lightning_studio/on_start.sh` runs
`tools/machines/lightning_studio/on_start.sh` of the deployed copy. That script
installs the folders again and runs `uv sync`, then starts the host in the tmux session
`priority-host` and the idle guard in the tmux session `priority-guard`. The
host starts again after each failure. The log of the start is in
`~/.lightning_studio/logs/`.

### The idle guard

`tools/idle_guard.sh` stops the studio (ADR-0057). Each minute it checks, and it
stops the studio when all of these are true:

- `state/beat`, which the host writes while the team must stay awake, is more
  than 5 minutes old.
- The studio started more than 15 minutes ago.
- No ssh session runs a program, and no ssh terminal had input or output in the
  last 30 minutes. A tunnel does not count.
- The browser editor wrote no heartbeat in the last 10 minutes.
- No container runs.

It ends the host, waits 30 seconds, then stops the studio.
`tmux attach -t priority-guard` shows the errors of the guard. The studio facts
are in `tools/machines/lightning_studio/machine.sh`.

### The state folder

`~/priority-dev-vision/state/` on the studio holds what a stop must keep:

| File | Content |
|---|---|
| `store.sqlite` | the records of the host |
| `store.sqlite.policy.json` | the policy file that the steer gate reads |
| `priority.yaml` | the config file of the host: models and repos |
| `store.sqlite.config-changes.jsonl` | one line for each save on the Settings tab |
| `beat` | the file that the host writes while the team must stay awake |
| `page-token` | the token of the web page, mode 600 |
| `web.sock` | the Unix socket of the web page, mode 600 |
| `token-on-socket` | shows that `deploy.sh` deleted the token of the TCP port |
| `host.log` | the output of the host, without the token |
| `host.env` | the optional settings below |
| `host.off` | when present, a studio start installs but starts no host and no guard |

The Telegram bot allows one poller. Before you start a laptop host with the same
bot, turn the studio host off. The studio must run for this command:

```
ssh lightning 'mkdir -p ~/priority-dev-vision/state && touch ~/priority-dev-vision/state/host.off && { pkill -TERM -f "[w]eb_page_host.ts --store" || true; }'
```

The file stays through stops and deploys, and `open.sh` does not open a host that
is off. To turn the host on again, remove the file, then run `deploy.sh`.

### host.env

`state/host.env` is a shell file of `NAME=value` lines, with mode 600. It lives
only on the studio. `host.sh` and `guard.sh` read it when `on_start.sh` starts
their sessions. A restart of a failed host does not read it again, so run
`deploy.sh` after a change.

| Variable | Effect |
|---|---|
| `PRIORITY_TELEGRAM_ALLOW` | Telegram user ids that the bot takes messages from, split by commas. Without it, Telegram is off. |
| `PRIORITY_TELEGRAM_USER` | Telegram username that every job sends to. It needs the allow ids. |
| `PRIORITY_REPORT_AT` | time of the daily day report on Telegram, as `HH:MM` in the time of the studio. It needs the allow ids. |
| `TELEGRAM_API_URL` | a stand-in for the Telegram Bot API, for tests. The host then gets no real bot token. |
| `PRIORITY_ORCHESTRATOR_MODEL` | model of the orchestrator, as `provider/modelId` (see Models) |
| `PRIORITY_INSPECTOR_MODEL` | model of the inspector |
| `PRIORITY_STOP_READER_MODEL` | model of the stop reader |
| `PRIORITY_TEAM_LEAD_MODEL` | model of a team lead |
| `PRIORITY_MODEL_KEY_ENV` | names of the model key variables that a team lead can use, split by commas. Default: `OPENROUTER_API_KEY`, `NVIDIA_API_KEY`, and `OLLAMA_API_KEY`, each when `~/priority-dev-vision/.env` holds it at the host start. Set it only to allow fewer |
| `PRIORITY_OPENROUTER_IGNORE` | OpenRouter upstream providers that the orchestrator, the inspector, and the team leads never use, split by commas, default `Inworld`. Set and empty: none. `Inworld` drops arguments of DeepSeek tool calls. |
| `PRIORITY_RESTART_PAUSE` | seconds before a failed host starts again, default 10 |
| `PRIORITY_AWAKE_AFTER_WORK_MINUTES` | minutes that the host keeps the studio awake after the last work or message of the engineer, default 120 |
| `PRIORITY_AWAKE_WAITING_MINUTES` | minutes that the host keeps the studio awake while a team lead waits on the engineer, default 480 |
| `PRIORITY_GUARD_BEAT_SECONDS` | age at which the beat file is old, default 300 |
| `PRIORITY_GUARD_UPTIME_SECONDS` | time after a start with no stop, default 900 |
| `PRIORITY_GUARD_PAUSE_SECONDS` | time between two checks, default 60 |
| `PRIORITY_GUARD_SETTLE_SECONDS` | wait between the end of the host and the stop, default 30 |
| `PRIORITY_GUARD_TTY_IDLE_SECONDS` | quiet time after which an ssh terminal does not count, default 1800 |
| `PRIORITY_GUARD_EDITOR_IDLE_SECONDS` | heartbeat age after which the browser editor does not count, default 600 |

### Models

The config file of the host is `state/priority.yaml` on the studio (ADR-0060).
The Settings tab of the web page writes `models.orchestrator`,
`models.team_lead`, and `models.sub_agent` there, and also the `repos` list. For
each use of a model, the first source that sets a value wins:

1. the config file
2. a flag of `web_page_host.ts` (`host.sh` passes no model flag)
3. the `PRIORITY_..._MODEL` variable of the host, such as from `host.env`
4. the same variable in `~/priority-dev-vision/.env`
5. the default in `hosts/durable/model_settings/host_models.ts`

The config file has no field for the inspector or the stop reader. A sub agent
takes the model of the team lead when `models.sub_agent` is not set. A new team
lead model applies at the next start of a team lead. A new orchestrator model
applies at the next host start.

### Keys

The model keys live only in `~/priority-dev-vision/.env` on the studio, with
mode 600. Never print a key, and never copy a key into a record, a log, or a
commit.

The active `OPENROUTER_API_KEY` line of that file must hold a key with credit.
The host takes the last active line of `OPENROUTER_API_KEY`, `NVIDIA_API_KEY`,
and `TELEGRAM_TOKEN`. Telegram needs `TELEGRAM_TOKEN`.

The secrets of jobs are in the vault `~/priority-dev-vision/secrets/`, one file
for each name. To add one, run `tools/add-secret.sh NAME` on the studio. A repo
job reads the GitHub token from the vault name `GITHUB_PERSONAL_ACCESS_TOKEN`.
