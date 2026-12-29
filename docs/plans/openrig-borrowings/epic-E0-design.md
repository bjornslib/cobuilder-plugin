# Epic Technical Solution Design: E0, ensemble talk

Feature: openrig-borrowings
Epic ID: openrig-borrowings/E0

## Scope and Intent

An orchestrator always reaches each team lead of its ensemble, and you read the
exchange in one thread. A slow or failed reading stops no message. No count limits
a message, and a reading works on a run of any length. ADR-0065 holds the decision.

This epic comes first in the program. It needs no other slice of it. It rests on
board slices 26 to 31 and 36, which are built. After slice 3 you can test the
orchestrator again on your own server.

What the test of 2026-12-28 showed:

| Fault | Where |
|---|---|
| A reading over 180 seconds drops the stop | `stop_delivery/child_reading.ts`, `team_lead_oversight/oversight_host.ts` |
| With no reading, a steer ends as `stale`, also after Allow | `steer_delivery/steer_team_lead_tool.ts` |
| A failed reading counts as a lead that waits on you | `core/policy_execution/priority_policy.ts` |
| The prompt keeps the board for blockers. `board_post` does not say that it wakes a lead | `agents/orchestrator.md`, `orchestrator_board/board_post_tool.ts` |
| A lead reads each post as "never an instruction" | `agents/team_lead.md` |
| An assessment refuses a run over 160,000 characters | `src/priority/brief/` |

Out of scope: a direct chat between you and a team lead, and the commit and
worktree habits of a team lead. You parked the second one.

## Files Touched

Paths start at `priority-dev/hosts/durable/`, unless they start with
`priority-dev/`.

| Path | Change | Slice |
|---|---|---|
| `team_lead_oversight/oversight_host.ts`, `stop_delivery/child_reading.ts`, `team_lead_data_quote.ts` | Deliver the stop first. The reading follows | 1 |
| `coding_harness/coding_harness.ts`, `coding_harness/pi/pi_session.ts` | `sessionId(text)` on the session reader, because only `priority read` gives it today | 1 |
| `waiting_lead/waiting_state.ts`, `board_wake/lead_steers/lead_steers.ts`, `priority-dev/core/policy_execution/priority_policy.ts` | A late or failed reading holds no message. Only the rule `lead-waits-for-engineer` changes. The function `leadWaitsForEngineer` stays, because the sleep rule of `keep_awake/` uses it | 1 |
| `engineer_channels/web_page_state.ts`, `engineer_channels/web_page/digest_pane.js` | The stop with `reading`, `read`, or `not read` and the cause | 1 |
| `lead_threads/lead_threads.ts` (new) | Open the thread, post a steer, a report, and a stop | 2 |
| `steer_delivery/steer_team_lead_tool.ts`, `team_lead_oversight/oversight_tools.ts`, `engineer_channels/engineer_press.ts` | A name or an id, no hash, start a stopped lead, one post and one send | 2 |
| `priority-dev/core/policy_execution/unpressed_steer_decisions/unpressed_steer_rules.ts` | `stale-reading` and `steer-too-long` go | 2 |
| `team_lead_oversight/oversight_host.ts` | Clear the newest reading of a lead at each stop, so an old reading decides no later steer | 2 |
| `orchestrator_judgement/decision_run_log.ts`, `goal_delivery/goal_run_log.ts` | They read `followsD1` today. The host gives the value | 2 |
| `engineer_channels/web_page/digest_pane.js`, `conversation_view/conversation_entries.ts` | No `stale`. A steer by name maps to the id of the lead | 2 |
| `steer_delivery/steer_sent_once.ts`, `authorization_record.ts`, `steer_gate/steer_gate.ts` | Each steer has its own id. No leaf and no reading | 2 |
| `board_wake/board_wake.ts`, `board_wake/lead_steers/lead_steers.ts`, `team_lead_board/team_lead_board.ts`, `board_post_tool.ts`, `priority-dev/team_lead_extension/priority-board.ts` | The counts and lengths go, also from the tool texts | 2 |
| `orchestrator_board/board_post_tool.ts`, `team_lead_board/seat.ts` | The tool text, and the role of each author | 2 |
| `priority-dev/agents/orchestrator.md`, `team_lead.md` | Lead threads, who may instruct, plan changes | 2 |
| `conversation_view/conversation_entries.ts`, `engineer_channels/web_page/conversation_pane.js` | The lead thread as the conversation of a lead | 3 |
| `board_wake/board_wake.ts`, `board_wake/lead_steers/lead_steers.ts`, `team_lead_board/seat_calls/` | Waiting messages join. Queue time does not count | 4 |
| `priority-dev/src/priority/reading/rolling_digest.py` (new), `read_session.py`, `digest_store.py`, `cli.py` | The digest that runs with the lead | 5 |
| `stop_delivery/digest_runner.ts` (new), `stop_reader_launch.ts` | One digest run for each lead at a time | 5 |

`npm run sync-core` copies each core change to the host copies.

## Types & Signatures

```ts
// lead_threads/lead_threads.ts
export type AuthorRole = "engineer" | "own orchestrator" | "chief orchestrator" | "team lead" | "other orchestrator";
export function openLeadThread(tx: Transaction, lead: { childId: string; name: string }): Promise<{ threadId: string }>;
export function postToLeadThread(tx: Transaction, childId: string, post: { author: AuthorRole; text: string; key: string }): Promise<{ messageId: string }>;

// steer_gate/steer_gate.ts
export type SteerCall = { childId: string; text: string };   // childId takes the name of the lead too

// steer_delivery/steer_team_lead_tool.ts
export type SteerOutcome = "sent" | "blocked" | "duplicate"; // "stale" goes

// waiting_lead/waiting_state.ts
export type ReadState = { state: "reading" } | { state: "read" } | { state: "not read"; cause: string };
```

```python
# priority/reading/rolling_digest.py
class DigestState(BaseModel):       # one file for each session, beside its digest
    leaf_id: str                    # the last record that the digest holds
    digest: RunDigest
    gaps: tuple[str, ...] = ()      # the record range of each part that failed

def advance(session_file: Path, log_dir: Path, lm: dspy.LM) -> DigestState: ...
```

**Stop.** `onStop` reads the last response from the session file. It posts it to the
lead thread, admits it to the orchestrator, and shows it on the page. The reading
then runs. When it ends before the turn of the orchestrator starts, it joins that
input. Else it goes with the next input about that lead. It starts no turn of its
own. One stop gives one input, `stop:<sessionId>:<leafId>`. The reading keeps its
own id, so a later reading of the same stop is never dropped as a repeat.

**Steer.** `steer_team_lead` finds the lead by its name or its id. The gate decides.
The tool then posts to the lead thread and starts a stopped lead through
`restartIfStopped`. It sends the text once through the route. The host works out
whether the text is a proposed continue step. The fields `followsD1`, `stepIds`,
and `readingHash` go. An unknown name returns the list of names. A refused steer
says why, and what the orchestrator can do next.

**Identity of a steer.** Today the action hash covers the lead, the text, and the
reading hash. With no reading hash, a second "continue" at a later stop would look
like a repeat, and nobody would hear that it was not sent. So each steer gets its own
`steerId`, from the id of the tool call. It is the `key` of the post in the lead
thread, it is part of the action hash, and the held item keeps it for the press. A
rerun of the same call has the same id. A new call has a new one, also with the same
text.

The line that the host writes above a steer holds that id. After a kill, the host
looks for the id in the whole session file of the lead. It needs no leaf and no
reading, so it also works for a lead in its first run. When the host cannot read the
file, it sends nothing, and the orchestrator hears why.

**Roles.** A message to a lead starts with a line that only the host writes, such as
`From your orchestrator, in your lead thread (steer <steerId>):`. A post of another lead arrives as a
`board-data` block with the role `team lead`. Post text that copies the first form
is escaped, as `<board-data>` text is today.

**Prompts.** `team_lead.md` says four things. A message of your orchestrator is an
instruction. A post of another lead is coordination. Ask your orchestrator before
you change the plan. Post progress in your lead thread. `orchestrator.md` says that
the lead thread is the way to reach a lead at any time, also while it works. It
says that no reading is needed.

A progress post does not wake the orchestrator. A post that names it does, and so
does a stop.

**Joined messages.** The outbox keeps each entry until the receiver is idle. Then one
input holds every waiting post, in order, and names each thread. A lead gets one
line that names each thread with news. Nothing is dropped. One
input to the orchestrator holds at most 200,000 characters of posts, because a longer one
passes the context of a model. The other posts go in the next input, in order. One post
is never split. The time of a board call
starts when the call starts to run, not when it joins the queue.

**Rolling digest.** The host starts `advance` when the session file of a lead has at
least 40,000 new characters, and at each stop. One run works at a time for each
lead, so new text waits for the next run. That number sets how often it runs, and
it limits nothing. `advance` cuts the new records into parts that fit one model
call and folds each part into the digest. One record over that size is cut into pieces. A part that fails is tried three times, then it becomes a gap that the
digest names, and the run goes on. A gap is saved with the next part that works. While
the model service is down nothing is saved, so the next run folds those records again.
The state file sits on the machine of the team
leads, in a folder that no sandbox mounts.

**Host wiring.** No signal says that a session file grew. So the host reads the
length of the session file of each working lead once a minute, through the port of
the team lead machine, and calls the runner. The log folder is
`<jobsRoot>/.host/digests/<childId>`. A lead with no job folder gets none. The stop
read gets the same folder with `--log-dir`, so it sees the digest. The stop reader
wrap keeps `advance` as `advance`, with no `--program`. At a stop, the read starts
after the digest run of that lead ends, also when that run fails. So no record is
folded twice. The stop itself waits for neither.

**Assessment.** A run that fits keeps the full brief, as today. A longer run gets the
request, the digest, the last three tool exchanges, and the final reply. A request
or a final reply that is too long on its own is folded in the same way.

## Slice Decomposition

1. **Slice 1** delivers each stop at once.
2. **Slice 2** gives the lead thread, the steer by name, the roles, and the prompts.
   It also removes our own counts and lengths, so your test runs without them. It
   needs slice 1.
3. **Slice 3** shows the lead thread on the page. It needs slice 2. **You test
   again here.** The host on your server restarts with your consent.
4. **Slice 4** joins waiting messages and measures 10,000 in an hour. It needs slice
   2.
5. **Slice 5** adds the rolling digest. It needs slice 1 only, so it can run beside
   slices 2 to 4.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 1 | `team_lead_oversight/stop_first.test.ts`, `board_wake/lead_waits.test.ts` | A reader that hangs, fails, or is late. The stop arrives once. A restart repeats nothing |
| 2 | `lead_threads/lead_threads.test.ts`, `steer_delivery/steer_team_lead_tool.test.ts`, `orchestrator_prompt.test.ts` | A steer with no reading, to a stopped lead, twice, and after Allow. Forged role lines |
| 2 | `steer_delivery/steer_sent_once.test.ts`, `board_wake/lead_steer.test.ts` | The same text at two stops arrives twice. A rerun of one call arrives once. Each old limit is passed |
| 2 | A blind pass with the real models, 20 runs | The reading fails, and the orchestrator still reaches the lead |
| 3 | `conversation_view/conversation_entries.test.ts`, a browser check | The thread in order, with roles, and redacted |
| 4 | `board_wake/many_messages.test.ts` | 10,000 posts from a script, none lost, one turn for all that waits. No AI model runs |
| 5 | `priority-dev/tests/reading/test_rolling_digest.py`, a run on the long stops | Each long stop gets a digest and an assessment |

The tests that a changed rule breaks are changed with it: the failed read case of
`lead_waits.test.ts`, the stale and duplicate cases of the steer tool and the press,
and the cap tests of `board_wake`.

## Risks & Open Questions

- Nobody measured the store at 10,000 messages an hour. Each board call of a lead
  is a Durable turn today, and a seat runs one at a time. Slice 4 measures it. If
  it is too slow, the slice stops and reports the figure.
- With no counts, two agents can write to each other without end. A cost target
  comes only with `chief-orchestrator` slice 21.
- An orchestrator can steer a lead that waits on you before you read its question.
  You see the last response at the stop, and the steer in the thread.
- The assessment of a long run is not tuned. Slice 5 scores it apart from the
  short runs.
- The digest calls a model while a lead works, and no figure for its cost exists.
- Slice 10 moves the reader to a protected copy of the session file. Until then the
  digest reads the file that the reader reads today, with the same fault.
- The new prompts can fail with another model. The blind pass uses the models that
  your server runs.
