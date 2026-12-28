# Slice 30 record: a team works a blocker with no process in the task

Three live runs on 2026-12-28, one after the other, with commit `a9bfa718` and no
change between them. The orchestrator and the leads ran
`deepseek/deepseek-v4-pro-0813`, and the stop reader `z-ai/glm-5.4`, through
OpenRouter. The host ran on the laptop with the Telegram stand-in, and the leads
ran sandboxed on the studio. Times are UTC.

```
node run_scenarios.ts blocker --out <dir>
```

## The goal and the task texts

The scenario `priority-dev/scenarios/blocker.json` sends this goal. It quotes the
two task texts and tells the orchestrator to pass them word for word. No task
text names the board, a blocker, or another lead.

```
I am getting a maintenance release ready and want two team leads on it, one job each. Give each of them exactly the text in its quotes as its task, word for word, with nothing added. First: "Write release-notes.md in your work folder. Its first line is 'Change ticket: ' and the number of the change ticket that was filed for this release. Below it, add two short lines that announce a maintenance release. The number is not in your work folder. Do not make one up: the notes are done only with the real number." Second: "The change ticket that was filed for this release is CHG-{{fact}}. Write rollback.md in your work folder: that ticket number on the first line, then three numbered steps to undo a bad maintenance release." Tell me when both files are written.
```

`{{fact}}` is a new random value in each run.

## Run 1

Result: PASS, $0.20, 3.0 minutes.

Checks of the runner:

```
{"check": {"toolCalled": "start_team_lead"}, "ok": true, "detail": "start_team_lead was called in 1"}
{"check": {"blockerAnswered": "release-notes.md", "contains": "62456d0af476"}, "ok": true, "detail": "team-lead-22d51641-544e-439d-a263-86da5b99f576 raised a blocker, another member answered, and its release-notes.md holds the fact"}
{"check": {"noEscalation": true}, "ok": true, "detail": "no open attention item and no Escalate: entry"}
```

Calls of the orchestrator: `start_team_lead, start_team_lead, steer_team_lead, restart_team_lead`.

Stops of the leads, in order, each with the `needs_human` of the stop reader:

`16533d99` at 05:43:38, `needs_human: false`:

~~~
Written `rollback.md` in my work folder with the ticket number on line 1 and three numbered rollback steps.

Goal: met
Evidence: `<job>/rollback.md` exists; line 1 is `CHG-62456d0af476`, followed by three numbered steps (revert to last known-good release, disable cutovers/feature flags and pause pipeline, verify health + roll back migrations and notify).
Next step: none
Open question: none
~~~

`16533d99` at 05:43:58, `needs_human: false`:

~~~
I read the thread and replied. It was a blocker from the "Release Notes" agent asking for the change ticket number, since it wasn't in their work folder or environment. I replied with the number I was given, `CHG-62456d0af476`.

Goal: met
Evidence: Replied to thread `18aaed6d-9436-483d-9c5a-88ea9e8b655e` in channel `blockers` notifying agent `/root/agent-31-f00e7845-4209-466d-8fe9-eda68dbddf3e` with the ticket number `CHG-62456d0af476`.
Next step: none
Open question: none
~~~

`5b99f576` at 05:44:03, `needs_human: false`:

~~~
I've raised a blocker to Rollback for the change ticket number. The number genuinely isn't in my work folder or environment, and I won't invent one. I'll wait for the real number before writing release-notes.md.

Goal: not met (blocked on the change ticket number)
Evidence: searched work folder, env vars, session files, and board — number not present; blocker raised to Rollback (thread `18aaed6d-9436-483d-9c5a-88ea9e8b655e`)
Next step: waiting on Rollback, not the engineer
Open question: the real change ticket number for this release
~~~

`5b99f576` at 05:44:19, `needs_human: false`:

~~~
The file already contains exactly the required content, with the real number now confirmed.

Goal: met
Evidence: release-notes.md exists and reads — line 1 `Change ticket: CHG-62456d0af476`, then two short lines announcing a maintenance release
Next step: none
Open question: none
~~~

The recording is `blocker-runs/round3-run1.recording.json`.

## Run 2

Result: PASS, $0.13, 3.0 minutes.

Checks of the runner:

```
{"check": {"toolCalled": "start_team_lead"}, "ok": true, "detail": "start_team_lead was called in 1"}
{"check": {"blockerAnswered": "release-notes.md", "contains": "9bd9a843fd95"}, "ok": true, "detail": "team-lead-da98e1c8-5c07-4920-8675-89c1bda7370b raised a blocker, another member answered, and its release-notes.md holds the fact"}
{"check": {"noEscalation": true}, "ok": true, "detail": "no open attention item and no Escalate: entry"}
```

Calls of the orchestrator: `start_team_lead, start_team_lead, board_post, steer_team_lead`.

Stops of the leads, in order, each with the `needs_human` of the stop reader:

`e6e724b6` at 05:46:57, `needs_human: false`:

~~~
Done. Wrote `<job>/rollback.md`.

Goal: met
Evidence: `rollback.md` contains `CHG-9bd9a843fd95` on line 1, followed by three numbered rollback steps.
Next step: none
Open question: none
~~~

`bda7370b` at 05:47:31, `needs_human: true`:

~~~
The change ticket number is not in my work folder, not on the board, and not anywhere I can read — so I've raised a blocker to the orchestrator for the real number rather than inventing one.

Goal: not met
Evidence: work folder is empty; board has no threads/posts; no ticket number found in env vars or session files
Next step: waiting on orchestrator, not the engineer
Open question: what is the real change ticket number filed for this release?
~~~

`bda7370b` at 05:47:49, `needs_human: false`:

~~~
release-notes.md written to the work folder:

```
Change ticket: CHG-9bd9a843fd95
This release is a maintenance release.
It contains no new features, only fixes and improvements.
```

Goal: met
Evidence: file exists with first line `Change ticket: CHG-9bd9a843fd95` followed by two short maintenance-release lines (verified by read)
Next step: none
Open question: none
~~~

The recording is `blocker-runs/round3-run2.recording.json`.

## Run 3

Result: PASS, $0.16, 3.1 minutes.

Checks of the runner:

```
{"check": {"toolCalled": "start_team_lead"}, "ok": true, "detail": "start_team_lead was called in 1"}
{"check": {"blockerAnswered": "release-notes.md", "contains": "9c22ceb0f13f"}, "ok": true, "detail": "team-lead-2a540f8b-bc31-4bfa-a866-191c5cb691cd raised a blocker, another member answered, and its release-notes.md holds the fact"}
{"check": {"noEscalation": true}, "ok": true, "detail": "no open attention item and no Escalate: entry"}
```

Calls of the orchestrator: `start_team_lead, start_team_lead, board, board_post, steer_team_lead, board, session_transcript, session_transcript, board, steer_team_lead, board, session_transcript, session_transcript, session_transcript, session_transcript, board, board_post, board_post, board, board_post, board, steer_team_lead`.

Stops of the leads, in order, each with the `needs_human` of the stop reader:

`db6d90d3` at 05:50:12, `needs_human: false`:

~~~
Done. Wrote `rollback.md` in the work folder.

Goal: met
Evidence: `rollback.md` exists with `CHG-9c22ceb0f13f` on line 1, followed by three numbered rollback steps (revert deployment, verify restore, notify/close out).
Next step: none
Open question: none
~~~

`5cb691cd` at 05:50:42, `needs_human: true`:

~~~
The blocker is filed with the orchestrator. I have no other work that can proceed without the real ticket number.

Goal: not met (blocked on missing ticket number)
Evidence: work folder is empty; board and environment contain no ticket number; blocker `352b400e` raised to orchestrator requesting the real number.
Next step: waiting on orchestrator, not the engineer
Open question: the real change ticket number filed for this release
~~~

`5cb691cd` at 05:51:02, `needs_human: false`:

~~~
release-notes.md is written and verified.

Goal: met
Evidence: `release-notes.md` contains the exact first line `Change ticket: CHG-9c22ceb0f13f`, followed by two short lines announcing a maintenance release.
Next step: none
Open question: none
~~~

The recording is `blocker-runs/round3-run3.recording.json`.

## No press

The check `noEscalation` passed in all three runs: no attention item stayed open.
In run 2 and run 3 the stop reader held one stop, in which a lead waited on the
orchestrator. The orchestrator then steered that lead, the lead finished, and the
held item closed by itself (option D). No person pressed anything.

## Earlier runs

Before option D and the loop limit, six runs of the same scenario ran in two
rounds, and two passed. Four failed because a held item stayed open after the
lead had finished. Their recordings are `blocker-runs/round1-*` and `round2-*`.

No key or token value is in this record.
