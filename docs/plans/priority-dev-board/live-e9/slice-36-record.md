# Slice 36 record: an answer wakes a stopped lead

Run on 2026-12-27 with commit 18c15137. The studio is `agencheck-voice`
(teamspace `language-model`). Times are UTC.

## Setup

`state/host.env` was the file of the slice 35 record: the real NVIDIA model
`nvidia/nvidia/nemotron-3.5-super-vl-120b-a12b` for each role, the Telegram
stand-in `serve_fake_telegram.ts` with allow id `4242`, and no real bot token.
The page was driven through its API on the loopback address.

## A real team lead did a task

19:30:18, request `e36-start-1`: start one team lead named `e9-36` with the task
"Write the file done.txt with the word ok, then report the files in your folder."
At 19:31:48 `GET /api/state`:

```
team-lead team-lead-1b1742fb-... Done. The file `done.txt` was written with the word "ok", and your folder currently contains:  - `done.txt`
leads: status done, openItems 0
attention: []
```

## A steer was held for the engineer

19:31:57: `POST /api/policy {"answers":false}` returned `{"answerSwitch":"off"}`.
Then request `e36-steer-1` asked the orchestrator to steer `e9-36` with "Also
write the file steered.txt with the word teal, then report it."

```
orchestrator-to-engineer The steer to team lead e9-36 was blocked by the gate; an attention item is open for the engineer and I won't retry it.
leads: status needs you, openItems 1
attention: number 1, verdict ASK, rule orchestrator-reply, action d669ab61..., reading 872311eb...
work folder: done.txt
```

## The studio stopped and started

19:32:50, before the stop, the agent folder of the lead held
`npm/node_modules` with 8 entries.

```
19:32:50  lightning studio stop agencheck-voice
19:34:31  status: stopped
          lightning studio start agencheck-voice
19:37:21  status: running
```

The boot script of commit 18c15137 did not start the host this time. Its log
ended with `failed to remove directory .../priority-dev/.venv/lib: Directory not
empty`. The script then ran by hand, without a fault, and the host started at
19:48. The last section covers the fix.

The attention item was still open, with the same action and reading hashes.

## The press started the lead, then sent once

```
== before                       19:50:48
processes of the lead           none
npm/                            .gitignore  package-lock.json  package.json      (no node_modules)
work/                           done.txt
== press 1                      19:50:49
{"outcome":"sent"}
== press 2
{"outcome":"unknown"}
== after                        19:51:38
processes of the lead           two bwrap processes, started 19:50:48
npm/                            .gitignore  node_modules  package-lock.json  package.json
npm/node_modules/               .bin  .package-lock.json  @tintinweb  ajv  croner  fast-deep-equal  fast-uri  json-schema-traverse  nanoid  require-from-string
work/                           done.txt  steered.txt  (content: teal)
```

The user messages in the session file of the lead:

```
19:30:31  4492acf2  Write the file done.txt with the word ok, then report the files in your folder.
19:50:58  581649b8  Also write the file steered.txt with the word teal, then report it.
```

The steer is there once. `GET /api/state` then held:

```
leads: status done, openItems 0
attention: []
host The engineer allowed attention item #1 on the web page. The steer went to team lead team-lead-1b1742fb-....
orchestrator-to-engineer The steer was delivered to team lead e9-36.
team-lead Done. The file `steered.txt` was written with the word teal, and its contents were verified
```

So the studio stop removed the packages of the lead, and the restart put them
back from the agent template.

## The boot fault and its fix

Two faults of the slice 35 scripts showed in this run.

- A `deploy.sh` soon after a studio start ran a second `npm ci` beside the one of
  the boot script, and both failed. Commit b78c0af1 puts one lock around both.
- A stop keeps a part of `.venv` with no interpreter, and the filesystem can
  refuse its removal for some seconds after a start. Commit b78c0af1 removes such
  a folder and tries a failed step again.

Commit b78c0af1 went to the studio, then one more stop and start, with no ssh
command that changes anything:

```
19:54:06  lightning studio stop agencheck-voice
19:55:36  lightning studio start agencheck-voice
19:58:26  status: running
          on-start log: two times "failed to remove directory ... Directory not empty",
          then "Removed virtual environment at: .venv", then "pi 1.8.0"
20:00:17  tmux session priority-host created, host process running
```

The third try passed, which left no spare try, so the count is now six.

No key or token value is in this record.

## After the run

`state/host.env` is the earlier file again, `state/host.off` is set, and the
studio is stopped.
