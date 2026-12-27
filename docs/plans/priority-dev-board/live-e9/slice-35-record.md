# Slice 35 record: the team starts with the studio

Run on 2026-12-27 with commit 3acd7d19. The studio is `agencheck-voice`
(teamspace `language-model`). Times with a `Z` are UTC.

## Setup

`~/priority-dev-vision/state/host.env` (mode 600, no secret):

```
PRIORITY_TELEGRAM_ALLOW=4242
TELEGRAM_API_URL=http://127.0.0.1:62700
PRIORITY_{ORCHESTRATOR,INSPECTOR,STOP_READER,TEAM_LEAD}_MODEL=nvidia/nvidia/nemotron-3.5-super-vl-120b-a12b
PRIORITY_MODEL_KEY_ENV=NVIDIA_API_KEY
```

The models are real NVIDIA models. The key on the active `OPENROUTER_API_KEY`
line of the studio `.env` has no credit (see the slice 34 record). `4242` and the
URL point at the stand-in Telegram Bot API, `serve_fake_telegram.ts`.

The studio has no `rsync`, so `deploy.sh` sends a tar stream.

## One command brought the code

From the laptop, `priority-dev/tools/machines/lightning_studio/deploy.sh`,
09:47:18Z to 09:48:50Z:

```
added 510 packages in 25s
   Building priority-dev @ file:///teamspace/studios/this_studio/priority-dev-vision/priority-dev
      Built priority-dev @ file:///teamspace/studios/this_studio/priority-dev-vision/priority-dev
 ~ priority-dev==0 (from file:///teamspace/studios/this_studio/priority-dev-vision/priority-dev)
pi 1.8.0
```

At 09:48:59Z, `tmux ls` showed `priority-host`, the host process ran with
`--store .../state/store.sqlite --team-leads local --sandbox`, and `state/` held
`page-token`, `host.log`, and `store.sqlite` with mode 600. The page URL in
`host.log` reads `#token=<see page-token>`.

## A record before the stop

At 09:49:15Z a message went to the stand-in:

```
Remember this word for later: heron. Reply with one short line.
sent 4242: Got it — "heron" remembered.
```

`GET /api/state` held both messages. The mtime of `page-token` was
`09:48:50.674633152`.

## Stop and start through the API

No ssh command ran between these steps.

```
09:50:39Z  lightning studio stop agencheck-voice
09:52:03Z  status: stopped
           lightning studio start agencheck-voice
09:54:39Z  status: running
```

The observation at 09:56:42Z (`uptime -s`: 09:52:19):

- The boot log `~/.lightning_studio/logs/on-start-2026-12-27T09:54:36.log` held
  the installs and `pi 1.8.0`.
- `tmux ls`: `priority-host`, created 09:56:33Z. The host process started at
  09:56:34Z.
- `GET /api/state` held the two messages of 09:49 with the same times.
- The mtime of `page-token` was still `09:48:50.674633152`.
- The command line of the host held no key (a count of key patterns gave 0).
- `host.log` held `Telegram getUpdates failed: ... ECONNREFUSED 127.0.0.1:62700`
  lines, because the stand-in does not outlive a studio stop.

## The host answered through Telegram

The stand-in was started again, and at 09:56:57Z:

```
Which word did I ask you to remember before the restart? Answer with that word.
sent 4242: heron
```

## A failed host started again

At 09:57:00Z, `pkill -KILL` ended the host:

```
host exited with a failure: starting it again
   5761 Sun Dec 27 09:57:09 2026 node web_page_host.ts --sto...
```

## The real bot poll

`host.env` then got the allow id and user of the engineer's laptop script, with no
`TELEGRAM_API_URL`. The tmux session started again at 09:57:40Z. After 45 s:

```
Telegram is on for 1 sender(s), and every job sends to @<user>.
getUpdates failures since this start: 0
```

The host command line held `--telegram-allow` and `--telegram-all-jobs`.

```
lines with a key value in host.log: 0
lines with the page token: 0
```

The first line counts the values of `OPENROUTER_API_KEY`, `NVIDIA_API_KEY`,
`TELEGRAM_TOKEN`, `GITHUB_PERSONAL_ACCESS_TOKEN`, and `OLLAMA_API_KEY`.

## After the run

`state/host.off` is set and the studio is stopped. While it is set, a studio start
installs and starts no host, so the laptop host keeps the bot.
