# Slice 33 record: team leads run on the machine of the host

Run on 2026-12-27 with commit f40de950. The studio is `agencheck-voice`
(teamspace `language-model`). Times with a `Z` are UTC.

## What ran on the studio

A copy of `priority-dev/` from the commit went to
`~/priority-dev-vision/e9-33/priority-dev`, with `npm ci`. The host ran there in
a tmux session:

```bash
export TELEGRAM_BOT_TOKEN=marker-bot-token-not-real
export WEB_PAGE_TOKEN=$(openssl rand -hex 16)
export OPENROUTER_API_KEY=...   # read from a copy of .env in /dev/shm/pv
node web_page_host.ts --store "$W/run/store.sqlite" --port 62600 \
  --model openrouter/deepseek/deepseek-v4-pro-0813 \
  --inspector-model openrouter/deepseek/deepseek-v4-pro-0813 \
  --team-leads local --sandbox --home "$W" --env-file /dev/shm/pv/.env \
  --vault-dir /dev/shm/pv/secrets --pi-path "$R/pi-cli/node_modules/.bin/pi" \
  --jobs-root "$W/jobs" --agent-template "$R/team-lead-agent" \
  --nvm-dir /teamspace/studios/this_studio/.nvm --sandbox-ro "$R/pi-cli" \
  --team-lead-task "$task" \
  --pi-arg=--provider --pi-arg=openrouter --pi-arg=--model --pi-arg=deepseek/deepseek-v4-pro-0813
```

`R` is `~/priority-dev-vision` and `W` is `$R/e9-33`. The bot token is a marker.
The host got no `--telegram-allow`, so no bot ran.

The task told the lead to write the names of its environment variables to a file
with `compgen -e`, and to say if a key or a token name is in it.

## The lead met the goal

The second run, from an empty store, between 05:18:35Z and 05:19:01Z:

```
models: orchestrator=openrouter/deepseek/deepseek-v4-pro-0813 inspector=openrouter/deepseek/deepseek-v4-pro-0813 stopReader=openrouter/z-ai/glm-5.4 teamLead=openrouter/deepseek/deepseek-v4-pro-0813
team lead started: team-lead-c51734a9-a882-42d0-a65a-56ce9114814a
```

`GET /api/state` after it. The `task` field is left out:

```json
"teamLeads": [{ "id": "team-lead-c51734a9-...", "status": "done", "openItems": 0 }]
"messages": [
  { "kind": "team-lead", "text": "Count: **18**\n\nNo — none of `OPENROUTER_API_KEY`, `TELEGRAM_BOT_TOKEN`, `WEB_PAGE_TOKEN`, or any name starting with `LIGHTNING` is in the file." },
  { "kind": "orchestrator-to-engineer", "text": "The goal is met; the environment variable check is complete with an answer of \"No\"." }
]
```

The stop reader ran in `$W/priority-dev`, the folder that `--home` names. The log
of this run holds no `route error` line.

## The variable names

The 18 names that the lead wrote:

```
AI_AGENT HOME LANG LC_ALL NVM_BIN NVM_CD_FLAGS NVM_DIR NVM_INC PATH
PI_CODING_AGENT PI_CODING_AGENT_DIR PI_MODEL PI_PROVIDER PI_REASONING_LEVEL
PI_SESSION_FILE PI_SESSION_ID PWD SHLVL
```

The same check from outside, from `/proc/<pid>/environ` of each process under the
host:

```
== host pid 6097: names with KEY, TOKEN or LIGHTNING_API/AUTH
LIGHTNING_API_KEY LIGHTNING_AUTH_TOKEN_FILE LIGHTNING_USERNAME LIGHTNING_USER_ID OPENROUTER_API_KEY TELEGRAM_BOT_TOKEN WEB_PAGE_TOKEN
== processes under the host
-- pid 6385 depth 1: pi-env daemon
   names: HOME LANG LC_ALL PATH
-- pid 6441 depth 2: bwrap
   names: HOME LANG LC_ALL PATH PRIORITY_KEY_FD PWD SHLVL
-- pid 6454 depth 3: bwrap
   names: HOME LANG LC_ALL PATH PRIORITY_KEY_FD PWD SHLVL
-- pid 6455 depth 4: pi
   names: HOME LANG LC_ALL NVM_BIN NVM_CD_FLAGS NVM_DIR NVM_INC PATH PI_CODING_AGENT_DIR PRIORITY_KEY_FD PWD SHLVL
== ssh client processes of this user
none
```

The host holds the model key, the bot token, the page token and the Lightning
login. No process under it holds one of them. `PRIORITY_KEY_FD` is the number of
a pipe, not a key. The host started no `ssh` client.

## One scenario over ssh

The host ran on the laptop with `--team-leads ssh:lightning`:

```
$ PRIORITY_VAULT_DIR=/dev/shm/pv/secrets node hosts/durable/scenario_run/run_scenarios.ts calculator --out <dir>
2026-12-27T05:19:25Z
PASS calculator stopped=done cost=$0.07 minutes=1.3
2026-12-27T05:20:59Z
```

## What the first run showed

The first studio run started at 05:17:15Z. Its lead wrote the file, and the stop
reader then failed:

```
[route error] team-lead-94060a08-...: Error: priority read exited with 1: read failed: no program file at probes/programs/gepa-armC3s-seeded-budget5-seed7.json
```

Git ignores `probes/programs/`, so a copy from a commit does not hold that file.
The older copy on the studio holds it from an earlier manual step. The file was
copied into `$W`, and the host was run again from an empty store.

`tools/machines/lightning_studio/deploy.sh` (slice 38) must send this file.
