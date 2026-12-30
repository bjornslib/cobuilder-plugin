# CLAUDE.md: priority-dev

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
tools/machines/lightning_studio/deploy.sh
```

The script copies `priority-dev/` to `~/priority-dev-vision/priority-dev/`
without `.env`, `node_modules`, and `fixtures/real/`. It deletes nothing on the
studio, so a file that you remove here stays there. It needs the program file
`probes/programs/gepa-armC3s-seeded-budget5-seed7.json`, which Git ignores.
`PRIORITY_MACHINE` names another ssh host. The first deploy of a host with the
page socket deletes the old `page-token`, and the host makes a new one.

### After each start

The studio keeps its disk, but the `node_modules` folders come back empty. The
studio's `~/.lightning_studio/on_start.sh` runs
`tools/machines/lightning_studio/on_start.sh` of the deployed copy. That script
installs the folders again, then starts the host in the tmux session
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
only on the studio. The host reads it at each start. The guard reads it when
`on_start.sh` starts its session, so run `deploy.sh` after a change.

| Variable | Effect |
|---|---|
| `PRIORITY_TELEGRAM_ALLOW` | Telegram user ids that the bot takes messages from, split by commas. Without it, Telegram is off. |
| `PRIORITY_TELEGRAM_USER` | Telegram username that every job sends to. It needs the allow ids. |
| `PRIORITY_REPORT_AT` | time of the daily day report on Telegram, as `HH:MM` in the time of the studio. It needs the allow ids. |
| `TELEGRAM_API_URL` | a stand-in for the Telegram Bot API, for tests. The host then gets no real bot token. |
| `PRIORITY_ORCHESTRATOR_MODEL` | model of the orchestrator, as `provider/modelId` |
| `PRIORITY_INSPECTOR_MODEL` | model of the inspector |
| `PRIORITY_STOP_READER_MODEL` | model of the stop reader |
| `PRIORITY_TEAM_LEAD_MODEL` | model of a team lead |
| `PRIORITY_MODEL_KEY_ENV` | name of the model key of the team leads, default `OPENROUTER_API_KEY` |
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

### Keys

The model keys live only in `~/priority-dev-vision/.env` on the studio, with
mode 600. Never print a key, and never copy a key into a record, a log, or a
commit.

The active `OPENROUTER_API_KEY` line of that file must hold a key with credit.
The host takes the last active line of each name. For Telegram, the file also
needs `TELEGRAM_TOKEN`.
