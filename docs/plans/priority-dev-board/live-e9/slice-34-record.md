# Slice 34 record: a second harness needs no change to the route

Run on 2026-12-27 with commit 09abd298. The studio is `agencheck-voice`
(teamspace `language-model`). Times with a `Z` are UTC.

## What ran on the studio

A copy of `priority-dev/` from the commit went to
`~/priority-dev-vision/e9-34/priority-dev`, with `npm ci`. The stop reader also
needs `probes/programs/gepa-armC3s-seeded-budget5-seed7.json`, which git ignores,
so it was copied in. The host ran in a tmux session:

```bash
export TELEGRAM_BOT_TOKEN=marker-bot-token-not-real
export WEB_PAGE_TOKEN=$(cat /dev/shm/pv/web_token)
export NVIDIA_API_KEY=...   # read from a copy of .env in /dev/shm/pv
M=nvidia/nvidia/nemotron-3.5-super-vl-120b-a12b
export PRIORITY_STOP_READER_MODEL=$M PRIORITY_TEAM_LEAD_MODEL=$M
node web_page_host.ts --store "$W/run/store.sqlite" --port 62600 \
  --model $M --inspector-model $M \
  --team-leads local --sandbox --model-key-env NVIDIA_API_KEY --home "$W" \
  --env-file /dev/shm/pv/.env --vault-dir /dev/shm/pv/secrets \
  --pi-path "$R/pi-cli/node_modules/.bin/pi" --jobs-root "$W/jobs" \
  --agent-template "$R/team-lead-agent" --nvm-dir "$HOME/.nvm" --sandbox-ro "$R/pi-cli" \
  --pi-arg=--provider --pi-arg=nvidia \
  --pi-arg=--model --pi-arg=nvidia/nemotron-3.5-super-vl-120b-a12b
```

`R` is `~/priority-dev-vision` and `W` is `$R/e9-34`. The bot token is a marker.
The host got no `--telegram-allow`, so no bot ran. The page was driven through
its API on the loopback address.

The models are real NVIDIA models, not the default DeepSeek ones. The key on the
active `OPENROUTER_API_KEY` line of the studio `.env` had no credit: each request
failed with `402 This request requires more credits`.

## The lead started through the adapter

The `bwrap` command line of the live lead ended with:

```
--setenv PI_CODING_AGENT_DIR ~/priority-dev-vision/e9-34/jobs/team-lead-5a123534-.../session/team-lead-5a123534-....agent
--mode rpc --session ~/priority-dev-vision/e9-34/jobs/team-lead-5a123534-.../session/team-lead-5a123534-....jsonl --tools +grep,+find,+ls --provider nvidia --model nvidia/nemotron-3.5-super-vl-120b-a12b
```

The names in the environment of the lead's Pi process:

```
HOME LANG LC_ALL NVM_BIN NVM_CD_FLAGS NVM_DIR NVM_INC PATH PI_CODING_AGENT_DIR PRIORITY_KEY_FD PWD SHLVL
```

`PRIORITY_KEY_FD` is the number of a pipe, not a key.

## The lead met the goal and used the board

Request `start-1` at 09:14:41Z. The task: post `lead: started` to a new channel
`e9-34`, write `done.txt` with `ok`, and report the files.

`GET /api/board` showed the post of the lead:

```json
{"threads":[{"id":"a410bc23-51be-40bd-baf5-c6bf81db919e","channel":"e9-34","title":"lead: started","author":{"kind":"team-lead","name":"e9-34-task", ...
```

`GET /api/state` at 09:16:14Z held the stop of the lead and the reading of the
orchestrator:

```
team-lead Done. Summary of work:
1. **Board post**: Posted "lead: started" to the new channel `e9-34` (thread/message id `a410bc23-51be-40bd-baf5-c6bf81db919e`).
2. **File write**: Wrote `done.txt` with content `ok`.
orchestrator-to-engineer The team lead completed all three steps: ... The task is done.
```

## The lead took a steer

Request `steer-2` at 09:16:24Z asked the orchestrator to steer the lead. The
conversation of the orchestrator:

```
tool-call steer_team_lead {"childId":"team-lead-5a123534-...","text":"Also write the file steered.txt with the word teal, then report it.","followsD1":false,"stepIds":[],"readingHash":"7e805253..."}
gate ALLOW orchestrator-reply
authorization action f194f54a..., rule orchestrator-reply, sent
tool-result steer_team_lead Steer outcome: sent. The steer went to the team lead.
```

The session file of the lead (UTC time, entry id, role, text):

```
header cwd ~/priority-dev-vision/e9-34/jobs/team-lead-5a123534-.../work
09:14:53 c7732fa4 user Do these steps in order. 1. With the board tool, post the line "lead: started" to a new channel named e9-34. 2. Write th
09:14:55 dc46d28b assistant board write
09:14:55 20a423d8 toolResult <board-data lead="team-lead-5a123534-..." thread=""> "{\"message_id\":\"a410bc23-...
09:14:55 b312fc0f toolResult Successfully wrote to done.txt
09:14:57 e02a1019 assistant Done. Summary of work: ...
09:16:29 cc2e9630 user Also write the file steered.txt with the word teal, then report it.
09:16:31 b8fb8de4 assistant write
09:16:31 f78f8ecd toolResult Successfully wrote to steered.txt
09:16:32 e40b44e9 assistant **File written:** - `steered.txt` — content: `teal`
```

`work/steered.txt` held `teal`, and the second stop reached the orchestrator.

## The inspector read the folder of the lead

Request `inspect-1` at 09:17:04Z. The answer at 09:17:15Z:

```
question: which files are in your folder, and what do they hold?
answer:
The folder contains two files:
- **done.txt** — holds the single word `ok`
- **steered.txt** — holds the single word `teal`
```

The log of this run holds no `route error` line.

## What the earlier attempts of the day showed

- A steer to a lead that has not yet stopped returns `stale`, or the gate denies
  it with `stale-reading`. The host has no reading to steer against. This is
  unchanged by this slice.
- The first lead with NVIDIA models had no key, because `--model-key-env`
  defaults to `OPENROUTER_API_KEY`. Pi exited at once, and the lead stayed
  `working` with no error in the log. The exit handling of the route is the same
  before and after this slice. This is an open gap.
