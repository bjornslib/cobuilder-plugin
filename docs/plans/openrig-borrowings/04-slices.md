# Slices: openrig-borrowings

Gate 4a for epics E0 to E9 of this program. Epic E10, at the end, holds follow-ups that
epic E0 found. It is not approved yet. The rows are in build order. Epic E0
comes first, so that you can test the orchestrator again after slice 3. Then come
the security slices. E0 needs only board work that is built. The other epics start
from the end state of board E8 and E9 of `priority-dev-board`.

Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

Rubrics path: `.cobuilder/rubrics/openrig-borrowings/`.

## Board work that is not built yet

This list is from 2026-12-27. Since then, board slices 26 to 31, 36, and 37 have
code on `design/priority-dev-board`. Board slice 38 is still open. These slices rest
on that work:

- Board slice 26, a role prompt file in a lead launch: slice 19.
- Board slice 27, the orchestrator prompt file: slices 7, 17, 27, and 28.
- Board slices 28 and 29, blocker threads: slices 13, 20, and 29.
- Board slice 36, a press starts a stopped lead: slices 11 and 13.
- Board slice 37, the sleep rule and turn tracking: slices 20, 24, 26, and 29.

## Order inside this program

A slice needs the slices above it in its own epic. It also needs these:

- Slice 5 needs 1 only, so it can run beside 2 to 4.
- Slice 10 moves the rolling digest of slice 5 to the protected copy too.
- Slices 13, 14, 28, and 29 build on the lead thread and the stop of slices 1 and 2.
- Slice 8 needs 6. Slice 10 needs 9. Slice 11 needs 6 and 8.
- Slice 34 needs 6, and slice 7 needs 34. Slice 17 extends the config reader of
  slice 34. The engineer asked for slice 34 on 2026-12-29, so its number is out
  of order.
- Slice 35 needs 8 and 15. The live run of slice 8 on 2026-12-29 showed the fault.
- Slice 12 needs 8. Slice 13 needs 11. Slice 14 needs 10. Slice 15 needs 9.
- Slice 16 needs 14 and 15. Slice 17 needs 12. Slice 18 needs 7.
- Slice 20 needs 7. Slice 22 needs 13. Slice 23 needs 14 and 21.
- Slice 25 needs 10. Slice 26 needs 13. Slice 27 needs 8, 14, and 26.
- Slice 29 needs 21, 26, and 27. Slice 30 needs 6.
- Slice 31 needs 17, 18, 27, and 30.

The tracker blocks each slice on the slice above it, so one build goes from 1 to 31.
The list above says what may run beside it.

On 2026-12-29 the epics and slices got new numbers in build order. An older note,
commit, or comment can use the old ones: E9 is now E0, E0 is E1, E8 is E2, E1 is E3,
E7 is E4, E2 is E5, E3 is E6, E4 is E7, E5 is E8, and E6 is E9. Old slices 27 to 31
are 1 to 5, and old slices 1 to 26 are 6 to 31.

## Program slices

| # | Epic | Slice | Ends with | Score | State |
|---|---|---|---|---|---|
| | **`openrig-borrowings/E0` - Ensemble talk.** An orchestrator always reaches its team leads, and you read the exchange. | | | | |
| 1 | `openrig-borrowings/E0` | **Each stop arrives at once** | The last response of a team lead reaches the orchestrator and the page at its stop. The reading follows. A late or failed reading loses nothing and holds no message. | 1 (attempt 1) | done |
| 2 | `openrig-borrowings/E0` | **The orchestrator reaches a lead by its name** | A steer needs the name and the text only. It lands in the lead thread, starts a stopped lead, and arrives once. No count or length of our own stops it. A lead treats it as an instruction, and it asks its orchestrator before it changes its plan. | 1 (attempt 1) | done |
| 3 | `openrig-borrowings/E0` | **You read the whole exchange in one thread** | The page shows the lead thread of each team lead: each message, report, and stop, in order, with its author. You can test the orchestrator again on your server. | 1 (attempt 1) | done |
| 4 | `openrig-borrowings/E0` | **Ten thousand messages an hour all arrive** | A busy agent gets every waiting message together in its next turn. 10,000 messages in an hour all arrive. | 1 (attempt 3) | done |
| 5 | `openrig-borrowings/E0` | **A digest runs with the lead, at any length** | The digest of a session grows while the lead works, and a stop adds only the last part. A run of any length gets a digest and an assessment. | 1 (attempt 1) | done |
| | **`openrig-borrowings/E1` - Named grants.** A team lead gets only what you give. | | | | |
| 6 | `openrig-borrowings/E1` | **Only your starting message gives a name** | A name that your starting message lacks starts nothing, and the reply names it. A Board notice, a blocker, a tool result, a "thanks", and a forwarded or bot message give nothing. A name in your message still reaches the team lead. | 1 (attempt 2) | done |
| 34 | `openrig-borrowings/E1` | **A GitHub link of a mapped repo is enough** | With a repo in `repo_access`, you send its link, and the team lead starts with a clone, the GitHub token, and the mapped secrets. The reply names them. A message that does not name the repo gives nothing. | 1 (attempt 1) | done |
| 7 | `openrig-borrowings/E1` | **A press gives what your message did not name** | The page shows an item with the task, the secret names, and the repo. Telegram sends it with a code to the chat that started the turn, or to your all-jobs chat. Allow, or your `/allow <code>`, starts that team lead once. Deny starts nothing. A forwarded or bot message presses nothing. The peer thread scenario passes with one press. | — | pending |
| | **`openrig-borrowings/E2` - Lead isolation.** One team lead cannot reach what belongs to another or to the host. | | | | |
| 8 | `openrig-borrowings/E2` | **Each repo job has its own clone** | A git hook or setting that one team lead writes never runs for another. No team lead can open the mirror. A repo job still pushes its branch. | 1 (attempt 1) | done |
| 9 | `openrig-borrowings/E2` | **The inspector reads only the job folder** | A team lead that rewrites its session header changes nothing that the inspector reads. With team leads over ssh, the host refuses to start with no sandbox. | 1 (attempt 2) | done |
| 10 | `openrig-borrowings/E2` | **A session file that is a link reads nothing** | A team lead that replaces its session file with a link gets an error. No text of the target reaches a model, the store, or the page. With `--team-leads local`, this keeps the files of the host out. | 1 (attempt 1) | done |
| 11 | `openrig-borrowings/E2` | **An old record starts with no secret** | A team lead saved before the grant rule starts with no secret and no token, also after a press. The page names what was dropped. An old repo job does not start, and the reply says why. | 1 (attempt 1) | done |
| 35 | `openrig-borrowings/E2` | **A restarted team lead cannot read the model keys** | A file that a team lead leaves in its agent folder or its session folder never runs at its next start. The team lead still works after a restart, with its packages, its role, and its board. | 1 (attempt 1) | done |
| | **`openrig-borrowings/E3` - Team lead state.** Team leads come through a restart. | | | | |
| 12 | `openrig-borrowings/E3` | **A restarted team lead keeps its model** | After a host restart or a studio stop, a team lead starts on the model that it started with. A model that the list no longer holds starts nothing and says why. | 1 (attempt 2) | done |
| 13 | `openrig-borrowings/E3` | **A steer wakes a stopped team lead** | A steer of the orchestrator starts a stopped team lead on its session, then arrives once. A press and a steer use one restart. A dropped Board steer, also a blocker wake, gives the orchestrator one message that names the team lead. No process of the old run survives. A host stop ends each process cleanly. | 1 (attempt 1) | done |
| 14 | `openrig-borrowings/E3` | **After a restart, missed work and lost steers are found** | After a host restart or a studio stop, a stop that the host never read is admitted once. A run that was cut off gives one message. A lost steer is reported and can be sent again. | 1 (attempt 2) | done |
| 15 | `openrig-borrowings/E3` | **Job files survive a machine restart** | Temporary files of each team lead sit on disk in its job folder and survive a studio stop. Each team lead sees only its own. Session files and work folders do this already. | 1 (attempt 1) | done |
| 16 | `openrig-borrowings/E3` | **The live restart report** | A report from the studio shows a host restart, and a studio stop and start, with a team lead in a run. It states the model, the number of processes, what was lost, and whether the Pi packages are still there. | — | pending |
| | **`openrig-borrowings/E4` - Web settings.** You set models and repos on the web page. | | | | |
| 17 | `openrig-borrowings/E4` | **One config file sets the models, and the page edits it** | You save a model on the Settings tab, it goes to the config file, and the next new team lead runs on it. A second host that starts with a copy of the file shows the same values. An unlisted model or an unknown field is refused with the cause. | 0.9375 (attempt 3) | done |
| 18 | `openrig-borrowings/E4` | **The repo list limits which repos a task may name** | With a list in the config file, saved from the page or by hand, a task that names another repo starts nothing and says why. A listed repo still needs your message or your press. | 1 (attempt 1) | done |
| 19 | `openrig-borrowings/E4` | **New team leads start their sub agents on your default model** | A built-in sub agent of a new team lead runs on the sub agent model of the config file, unless a work folder file names another. It gets no role prompt of the team lead. | 0.9286 (attempt 1) | done |
| | **`openrig-borrowings/E5` - Engineer asks.** Each question waits for you until it closes. | | | | |
| 20 | `openrig-borrowings/E5` | **An Escalate answer opens an item that you can answer** | An orchestrator answer that starts with `Escalate:`, also to a blocker, appears as an item on the page, and on Telegram for a job with a chat. Your answer closes it. An open question or grant item keeps the studio awake for up to 8 hours. | 0.93 (attempt 2) | done |
| 21 | `openrig-borrowings/E5` | **Every item closes with one reason and keeps a record** | You see each closed item with its reason, time, and answer. This covers gate, question, board post, and grant items. | 1 (attempt 2) | done |
| 22 | `openrig-borrowings/E5` | **A team lead that ends asks you** | A team lead whose process ends by itself with work open gives one item that names it. A host stop or a studio stop gives none. | 0.9 (attempt 2) | done |
| | **`openrig-borrowings/E6` - Day report.** Code tells you what happened. | | | | |
| 23 | `openrig-borrowings/E6` | **A day report on the web page** | The page shows what ran, what was sent without you, what waits, and each source that could not be read. No model runs. | 1 (attempt 3) | done |
| 24 | `openrig-borrowings/E6` | **The day report reaches Telegram once a day** | At the set time, or at the next host start, the host sends one report to Telegram. A host restart sends none twice. A studio stop during a send can send one again. | 0.71 (attempt 1) | pending |
| | **`openrig-borrowings/E7` - Team lead view.** You see what a team lead did. | | | | |
| 25 | `openrig-borrowings/E7` | **The page shows the own session of a team lead** | The conversation of a team lead shows its own messages, tool calls, and results, with vault values redacted. Only the coding harness adapter parses the file. | 0.9375 (attempt 2) | done |
| 26 | `openrig-borrowings/E7` | **Each team lead shows a true state with its age, context, and cost** | Each row shows working, stopped since a time, done, lost link, or unknown, with one line. Context use and cost show a figure or unknown. | 1 (attempt 2) | done |
| | **`openrig-borrowings/E8` - Done check.** Met means that a check passed. | | | | |
| 27 | `openrig-borrowings/E8` | **A job with a check shows met only after the host ran it** | With a `Check:` line in your `Goal:` message, the host runs the command with no secrets and shows met only when it passed. A check on a job with no repo starts nothing and says why. | 0.88 (attempt 3) | pending |
| 28 | `openrig-borrowings/E8` | **Your goal words arrive with each stop** | The orchestrator reads the words of your `Goal:` message with each stop of the job. | 1 (attempt 1) | pending |
| 29 | `openrig-borrowings/E8` | **A silent stop is reported once** | A team lead idle for 30 minutes, not done and with no open item, gives you one item. It names an open blocker thread of that team lead. A studio stop gives none. | 1 (attempt 1) | pending |
| | **`openrig-borrowings/E9` - Team file.** A colleague starts the same job. | | | | |
| 30 | `openrig-borrowings/E9` | **A bad team file fails with the exact reason** | A file with an unknown field or a policy field loads nothing and names the fault. So does a goal with a `secret:` or `repo:` word, or a line that starts with `Check:`. | 1 (attempt 2) | done |
| 31 | `openrig-borrowings/E9` | **A confirmed card starts the job of a team file** | The card shows the whole goal, and each repo, secret name, and model of the job. Only a confirm with its hash starts the job. | 1 (attempt 2) | done |
| | **`openrig-borrowings/E10` - Lead thread follow-ups.** What slices 1 to 3 found. Queued on 2026-12-29, not approved yet. | | | | |
| 32 | `openrig-borrowings/E10` | **The thread keeps older history and shows what did not reach a lead** | A team lead from before the lead threads still shows its earlier entries. A steer to a lead that did not start shows as not sent. A lead does no part of a change that a peer asks before its orchestrator answers. | — | pending |
| 33 | `openrig-borrowings/E10` | **No fault leaves a lead thread stuck or silent** | A hung write holds no later steer. A stop that could not be read or posted shows in the thread. An unknown name opens no item that Allow cannot clear. The orchestrator hears once of a reading that a restart cut off. | 1 (attempt 2) | pending |
