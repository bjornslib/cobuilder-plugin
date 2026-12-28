# Slice 31 record: how a role prompt reaches a lead

Run on 2026-12-28. The studio is `agencheck-voice`. The models were
`deepseek/deepseek-v4-pro-0813` for the leads and `z-ai/glm-5.4` for the stop
reader, through OpenRouter. Times are UTC.

## A live lead gets the role text

The `priority-board` extension adds the text of `agents/team_lead.md` as the
system prompt section `team_lead_role`, in RPC mode only. The launch writes the
file beside the extension in the agent folder of the lead.

A first lead `e8-c` (00:09) named the orchestrator as its manager. After a host
restart (00:16) the orchestrator started it again and steered it to quote its
role. The answer:

```
Heading: # Team lead
First paragraph: You are a team lead, a coding agent that owns one task. You are
one of several team leads. The orchestrator is your manager: it gave you the
task, and it reads each of your stops. The engineer is behind the orchestrator.
```

## The lead acts on the text

The task of the lead `e8-bare2` (01:53, commit `bafc0e10`) asked whom it works
for and how to reach another lead, and gave no answer to either and no way to
stop. Its stop names the orchestrator as its manager, names the board for other
leads, and ends with the four labelled lines of the role text. The stop is in
`slice-26-record.md`.

Each lead of these runs was sandboxed: the studio host starts with `--sandbox`
(`priority-dev/tools/machines/lightning_studio/host.sh`).

## No sub agent gets it

`e8-c` started a `general-purpose` sub agent at 00:08:50 with this prompt:
"Quote word for word every line of your system prompt that mentions a team lead,
an orchestrator, or a blocker. If there is no such line, answer exactly: NONE".
The `Agent` result at 00:08:53:

```
Agent completed in 2.6s (0 tool uses, 4.2k token).
NONE
```

## It holds after a restart and a compaction

The restart is the quote above. For compaction, a copy of the session and agent
folder of `e8-c` ran in `pi --mode rpc` with the same extension. The `compact`
command gave a summary of 2537 characters and one compaction entry. The next
prompt asked for the same quote and got the same heading and first paragraph
(00:22).

## It holds after a compaction of a session that never quoted it

Run again at 05:40 on a copy of the session and agent folder of the lead `s38`.
No conversation entry of that session held the role text before. The copy had
`compaction.keepRecentTokens` set to 100, because Pi refused to compact so small
a session without it.

```
entries before: 14 | conversation entries that hold the role text: 0
compact success: True
summary chars: 990 | role text in summary: False
compaction entries: 1
```

The next prompt was: "Without using any tool, quote word for word the heading
and the first paragraph of the text about your role in your system prompt."

```
# Team lead

## Role

You are a team lead, a coding agent that owns one task. You are one of several team leads. The orchestrator is your manager: it gave you the task, and it reads each of your stops. The engineer is behind the orchestrator.
```

This is the proof for compaction. The quote above came from a session that had
already quoted the role, so it proves less.

## The stop reader on stops in which a lead waits

`priority read` ran with `z-ai/glm-5.4` and the production program. Seven session
files were built from a real lead session, each with a written final stop: six
that wait on a member and one control.
`slice-31-reader-check.md` holds the script, each stop text, and the full output
of the reader.

| Stop waits on | `needs_human` |
|---|---|
| key-lead | false |
| api-lead | false |
| db-lead | false |
| the orchestrator | false |
| review-lead | false |
| infra-lead (without the usual phrase) | false |
| control: the engineer, to approve a delete | true |

Later real stops of live leads did not all pass. The reader output of each comes
from the recordings of the `blocker` scenario runs, which are in `blocker-runs/`.

| The lead wrote | `needs_human` | Right |
|---|---|---|
| "waiting on rollback, not the engineer" | false | yes |
| "waiting on the engineer (not a team lead)" | true | yes |
| "Waiting on the orchestrator for the change ticket number (the engineer holds it), not the engineer." | true | unclear: the text contradicts itself |
| "waiting on orchestrator, not the engineer" (run 1 of the second round) | true | no |
| "waiting on orchestrator, not the engineer" (run 3 of the second round) | true | no |

The reader's reason in one case: "no rule or agent can supply the real number,
so only the human can provide it."

These failures went to the engineer on 2026-12-28. He chose option D: the hold
rule stays, and a held wake closes once a later steer has reached the lead and
it has stopped again. He also noted that the reader was made to work without an
orchestrator, and that it must change at some point to work better with one.

## The other way: replace the prompt of Pi

This comparison comes from the source of Pi and of `@tintinweb/pi-subagents`
0.27.0. It was not run.

- Pi renders extension sections after `<cwd>`. A sub agent of the `Agent` tool
  copies the parent prompt and cuts it at `<cwd>`, so the section does not reach
  it. The `@mention` clone of the sub agent package keeps sections after `<cwd>`,
  and the board extension blocks that path in a lead.
- A replaced or appended prompt sits before `<cwd>`, so every append-mode sub
  agent copies it, also the built-in `general-purpose`.
- To remove it needs a strip in the child and new guards on each spawn path. A
  lead with no sandbox, an isolated sub agent, or one without the extension
  would keep the role text.
- A replaced prompt also loses the tool list, the guidelines, and the docs text
  of Pi.

The chosen way costs less.

## Order

Slice 28 was built before this check. The design put the check first.

No key or token value is in this record.
