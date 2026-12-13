# Run the route probe

The probe `route_trial_probe.ts` runs route R2a live. The Durable host runs on this Mac. One team lead is `pi --mode rpc --session <file>` on the second machine, started through pi-env `openProcess`. A stop of Pi reaches the orchestrator as a child reading, and the orchestrator decides one steer. `probe-record.md` holds the result.

The offline tests run with `cd priority-dev && npm test --workspace probes/route_choice`. They check the run log grammar (`route_trial_run.ts`) and the record (`probe_record.test.ts`). The host tests are in `hosts/durable/team_lead_oversight/oversight_host.test.ts`.

## Machines

| Role | Machine |
|---|---|
| Durable host, the orchestrator model, and the store | This Mac. It needs Node 22.19 or later and an `ssh-agent` that holds the key of the second machine |
| Second machine: Pi (the team lead) and `priority read` | The Lightning studio `agencheck-voice`. Reach it with the `ssh` alias `lightning` |

The studio can sleep. `ssh lightning` then says that the studio is not running. Start it with `lightning studio start agencheck-voice --teamspace language-model`, and stop it when the live runs end (`priority-dev/CLAUDE.md`).

## 1. Set up the second machine, once for each studio start

A new studio start can lose `node_modules` and `/tmp`. Check each item, and make the ones that are missing.

1. Host key. `probes/remote_coding/known_hosts` must trust the studio (step 2 of `probes/remote_coding/run.md`).
2. Pi 1.8.0 in its own folder, with the Ollama provider in `~/.pi/agent/models.json` (steps "Install Pi on the box" and "Give Pi a model" of `probes/remote_coding/run.md`). After a studio start, `npm ci` in `~/priority-dev-vision/pi-cli` makes `node_modules` again.
3. A `pi` program on the `PATH` of the ssh session. The route starts `pi` with no shell, so the program must find the key and the model by itself. The key stays in `~/priority-dev-vision/.env` on the studio:

```sh
ssh lightning 'cat > /home/zeus/.local/bin/pi <<"EOF"
#!/bin/bash
. "$HOME/.nvm/nvm.sh" >/dev/null 2>&1
set -a; . "$HOME/priority-dev-vision/.env"; set +a
exec "$HOME/priority-dev-vision/pi-cli/node_modules/.bin/pi" --provider ollama --model glm-5.4 "$@"
EOF
chmod 755 /home/zeus/.local/bin/pi'
```

4. The Python parts of priority-dev, so that `priority read` runs on the studio. From `priority-dev/` on this Mac:

```sh
COPYFILE_DISABLE=1 tar -cf - --exclude __pycache__ --exclude '*.pyc' pyproject.toml uv.lock program-scores.json src \
  probes/programs/gepa-armC3s-seeded-budget5-seed7.json \
  | ssh lightning 'mkdir -p ~/priority-dev-vision/priority-dev && tar -C ~/priority-dev-vision/priority-dev -xf -'
ssh lightning 'cd ~/priority-dev-vision/priority-dev && uv sync --frozen'
```

`program-scores.json` must come with the program. It gives `score_holds` its D1 score. The sha256 of the program file must be `94e74499…64e0bc9`, the key of D1 in that file.

5. The model settings of `priority read`. The default provider of priority-dev is Inception, and its key is not on the studio. The studio keeps the keys `OLLAMA_API_KEY`, `OPENROUTER_API_KEY`, and `NVIDIA_API_KEY`. On the run of the record, the OpenRouter key was expired (HTTP 401), and a read through NVIDIA gave no answer in 200 seconds. So the probe sets the Ollama endpoint with environment variables, and it changes no source file (`PRIORITY_READ_SCRIPT` in `route_trial_probe.ts`): `LLM_PROVIDER=inception LLM_BASE_URL=https://ollama.com/v1 LLM_MODEL=glm-5.4 LLM_API_KEY=$OLLAMA_API_KEY`. The score of D1 comes from a run with another model (mercury-3), so a Reading of this probe shows the program of D1 under `glm-5.4`.

Check the read on a fixture:

```sh
scp priority-dev/fixtures/made-up/pi/redacted-real-session.jsonl lightning:/tmp/
ssh lightning 'cd ~/priority-dev-vision/priority-dev && set -a && . ~/priority-dev-vision/.env && set +a && export LLM_PROVIDER=inception LLM_BASE_URL=https://ollama.com/v1 LLM_MODEL=glm-5.4 LLM_API_KEY="$OLLAMA_API_KEY" && uv run priority read --program probes/programs/gepa-armC3s-seeded-budget5-seed7.json /tmp/redacted-real-session.jsonl'
```

It prints one Reading with `"dialect": "pi"` in about 11 seconds.

## 2. Run the probe

The probe needs `OLLAMA_API_KEY` in its own environment for the orchestrator model. Read the key over `ssh` into the environment of the process. Never print it, and never write it to a file or a log.

The files of `core/policy_execution` import each other with no `.ts` ending, which `vitest` and the Pi loader accept and plain Node does not. The `--import` hook below adds the ending to a relative import that Node cannot resolve. It changes no file.

```sh
cd probes/route_choice
export OLLAMA_API_KEY="$(ssh lightning 'grep ^OLLAMA_API_KEY= ~/priority-dev-vision/.env' | sed -e 's/^OLLAMA_API_KEY=//' -e "s/^[\"']//" -e "s/[\"']\$//")"
HOOK='data:text/javascript,import{register}from"node:module";register("data:text/javascript,export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(/^\\.\\.?\\//.test(s))return n(s+\".ts\",c);throw e}}")'
node --import "$HOOK" route_trial_probe.ts > /tmp/route-R2a.log 2>&1
grep -v -i -E 'experimental|trace-warn' /tmp/route-R2a.log
```

Write the log to a file, because a pipe into `grep` holds the lines until the run ends. A run takes about 30 seconds. It exits 0 when the run passes every check of the grammar below, and 1 when it fails one.

The steps of one run:

1. The probe makes `/tmp/priority-dev-remote-coding` and `/tmp/priority-dev-route-choice` on the studio. The first is the working directory of Pi, and the second holds the session files.
2. The route starts Pi with a task of two steps. Step 1 writes a file. Then Pi stops with a status line that names step 2, and it asks nothing. So the Reading needs no person, and D1 can propose a `continue` step.
3. At `agent_settled`, the host runs `priority read` on the session file through pi-env, keeps the Reading as the newest of the team lead, and admits one quoted child reading to the orchestrator.
4. The orchestrator model decides. It may call `steer_team_lead`. The gate decides first. The probe gives the host the spike gate (`spike_rule_list.ts`), not the host default `steerGate`: the five rules of the spike rule list, with rule 5 ALLOW for a D1 `continue` step that the steer sends unchanged, and no `score_holds` check (epic-E4-design.md, risk 1). A D1 `continue` step has no text, so the spike gate reads "unchanged" as the bare word `continue`, and the probe adds that sentence to the instructions of the orchestrator. ALLOW writes the authorization record and then writes the steer on the stdin of Pi, as one `prompt` line with `streamingBehavior: "steer"`. ASK or DENY opens one attention item and sends nothing.
5. The probe waits until the orchestrator has answered. After a sent steer it also waits for the second stop of the team lead, and it counts the user messages of the session file that hold the steer text (the `[session file]` line).
6. The probe prints what the orchestrator did, prints the verdict, ends the Pi processes on the studio, and closes the host.

## 3. The run log

`describeRouteStep` in `route_trial_run.ts` writes these lines, and `judgeRouteRunLog` reads them. Both use this grammar, and the judge ignores every other line. `<iso>` is a UTC time such as `2026-12-12T21:39:09.734Z`.

```text
<iso> route trial started: route=R1|R2a|R2b machine=<ssh name> model=<team lead model>
<iso> team lead started: childId=<id> session=<session file>
<iso> stop read: childId=<id> leaf=<leaf id> readingHash=<hash>
<iso> child reading admitted: requestId=child.reading:<sessionId>:<leafId>
<iso> d1 score: dialect=<dialect> score=<n>|none stops=<n>|none score_holds=true|false
<iso> steer decided: verdict=ALLOW|ASK|DENY rule=<rule id> actionHash=<hash>
<iso> steer sent: childId=<id> actionHash=<hash>
<iso> attention opened: level=N0|N1|N2 verdict=ASK|DENY actionHash=<hash>
```

`d1 score` comes from `program-scores.json`, for the dialect of the Reading and the sha256 of the program of D1. `score_holds` comes from the Reading. The probe adds indented lines for the notifier and for the orchestrator (its tool calls, their results, and its text). They give context, and the judge ignores them.

The run verdict has these checks, in this order:

| Check | True when |
|---|---|
| `started` | a `route trial started` line and a `team lead started` line |
| `stopRead` | a `stop read` line |
| `readingAdmittedOnce` | at least one `child reading admitted` line, and no request id twice |
| `d1ScorePresent` | the first `d1 score` line has a number |
| `steerDecided` | at least one `steer decided` line |
| `steerHandled` | each decided action hash: ALLOW has exactly one `steer sent` line, and ASK or DENY has no `steer sent` line and at least one `attention opened` line. No `steer sent` line names an action hash that no line decided |

`chooseRoute` names R2a when R2a passes every check. It tries R1 or R2b only when R2a fails a check, and the first route that passes is the route of the record. `probe_record.test.ts` reads `probe-record.md` the same way.

## 4. After the run

Stop the studio when the live runs end: `lightning studio stop agencheck-voice --teamspace language-model`.
