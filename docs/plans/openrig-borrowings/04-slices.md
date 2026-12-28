# Slices: openrig-borrowings

Gate 4a for epics E0 to E9 of this program. The rows are in build order. Epic E9
comes first, so that you can test the orchestrator again after slice 29. Then come
the security slices. E9 needs only board work that is built. The other epics start
from the end state of board E8 and E9 of `priority-dev-board`.

Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

Rubrics path: `.cobuilder/rubrics/openrig-borrowings/`.

## Board work that is not built yet

This list is from 2026-12-27. Since then, board slices 26 to 31, 36, and 37 have
code on `design/priority-dev-board`. Board slice 38 is still open. These slices rest
on that work:

- Board slice 26, a role prompt file in a lead launch: slice 14.
- Board slice 27, the orchestrator prompt file: slices 2, 12, 22, and 23.
- Board slices 28 and 29, blocker threads: slices 8, 15, and 24.
- Board slice 36, a press starts a stopped lead: slices 6 and 8.
- Board slice 37, the sleep rule and turn tracking: slices 15, 19, 21, and 24.

## Order inside this program

A slice needs the slices above it in its own epic. It also needs these:

- Slice 31 needs 27 only, so it can run beside 28 to 30.
- Slice 5 moves the rolling digest of slice 31 to the protected copy too.
- Slices 8, 9, 23, and 24 build on the lead thread and the stop of slices 27 and 28.
- Slice 3 needs 1. Slice 5 needs 4. Slice 6 needs 1 and 3.
- Slice 7 needs 3. Slice 8 needs 6. Slice 9 needs 5. Slice 10 needs 4.
- Slice 11 needs 9 and 10. Slice 12 needs 7. Slice 13 needs 2.
- Slice 15 needs 2. Slice 17 needs 8. Slice 18 needs 9 and 16.
- Slice 20 needs 5. Slice 21 needs 8. Slice 22 needs 3, 9, and 21.
- Slice 24 needs 16, 21, and 22. Slice 25 needs 1.
- Slice 26 needs 12, 13, 22, and 25.

## Program slices

| # | Epic | Slice | Ends with | Score | State |
|---|---|---|---|---|---|
| | **`openrig-borrowings/E9` - Ensemble talk.** An orchestrator always reaches its team leads, and you read the exchange. | | | | |
| 27 | `openrig-borrowings/E9` | **Each stop arrives at once** | The last response of a team lead reaches the orchestrator and the page at its stop. The reading follows. A late or failed reading loses nothing and holds no message. |  | pending |
| 28 | `openrig-borrowings/E9` | **The orchestrator reaches a lead by its name** | A steer needs the name and the text only. It lands in the lead thread, starts a stopped lead, and arrives once. No count or length of our own stops it. A lead treats it as an instruction, and it asks its orchestrator before it changes its plan. |  | pending |
| 29 | `openrig-borrowings/E9` | **You read the whole exchange in one thread** | The page shows the lead thread of each team lead: each message, report, and stop, in order, with its author. You can test the orchestrator again on your server. |  | pending |
| 30 | `openrig-borrowings/E9` | **Ten thousand messages an hour all arrive** | A busy agent gets every waiting message together in its next turn. 10,000 messages in an hour all arrive. |  | pending |
| 31 | `openrig-borrowings/E9` | **A digest runs with the lead, at any length** | The digest of a session grows while the lead works, and a stop adds only the last part. A run of any length gets a digest and an assessment. |  | pending |
| | **`openrig-borrowings/E0` - Named grants.** A team lead gets only what you give. | | | | |
| 1 | `openrig-borrowings/E0` | **Only your starting message gives a name** | A name that your starting message lacks starts nothing, and the reply names it. A Board notice, a blocker, a tool result, a "thanks", and a forwarded or bot message give nothing. A name in your message still reaches the team lead. |  | pending |
| 2 | `openrig-borrowings/E0` | **A press gives what your message did not name** | The page shows an item with the task, the secret names, and the repo. Telegram sends it with a code to the chat that started the turn, or to your all-jobs chat. Allow, or your `/allow <code>`, starts that team lead once. Deny starts nothing. A forwarded or bot message presses nothing. The peer thread scenario passes with one press. |  | pending |
| | **`openrig-borrowings/E8` - Lead isolation.** One team lead cannot reach what belongs to another or to the host. | | | | |
| 3 | `openrig-borrowings/E8` | **Each repo job has its own clone** | A git hook or setting that one team lead writes never runs for another. No team lead can open the mirror. A repo job still pushes its branch. |  | pending |
| 4 | `openrig-borrowings/E8` | **The inspector reads only the job folder** | A team lead that rewrites its session header changes nothing that the inspector reads. With team leads over ssh, the host refuses to start with no sandbox. |  | pending |
| 5 | `openrig-borrowings/E8` | **A session file that is a link reads nothing** | A team lead that replaces its session file with a link gets an error. No text of the target reaches a model, the store, or the page. With `--team-leads local`, this keeps the files of the host out. |  | pending |
| 6 | `openrig-borrowings/E8` | **An old record starts with no secret** | A team lead saved before the grant rule starts with no secret and no token, also after a press. The page names what was dropped. An old repo job does not start, and the reply says why. |  | pending |
| | **`openrig-borrowings/E1` - Team lead state.** Team leads come through a restart. | | | | |
| 7 | `openrig-borrowings/E1` | **A restarted team lead keeps its model** | After a host restart or a studio stop, a team lead starts on the model that it started with. A model that the list no longer holds starts nothing and says why. |  | pending |
| 8 | `openrig-borrowings/E1` | **A steer wakes a stopped team lead** | A steer of the orchestrator starts a stopped team lead on its session, then arrives once. A press and a steer use one restart. A dropped Board steer, also a blocker wake, gives the orchestrator one message that names the team lead. No process of the old run survives. A host stop ends each process cleanly. |  | pending |
| 9 | `openrig-borrowings/E1` | **After a restart, missed work and lost steers are found** | After a host restart or a studio stop, a stop that the host never read is admitted once. A run that was cut off gives one message. A lost steer is reported and can be sent again. |  | pending |
| 10 | `openrig-borrowings/E1` | **Job files survive a machine restart** | Temporary files of each team lead sit on disk in its job folder and survive a studio stop. Each team lead sees only its own. Session files and work folders do this already. |  | pending |
| 11 | `openrig-borrowings/E1` | **The live restart report** | A report from the studio shows a host restart, and a studio stop and start, with a team lead in a run. It states the model, the number of processes, what was lost, and whether the Pi packages are still there. |  | pending |
| | **`openrig-borrowings/E7` - Web settings.** You set models and repos on the web page. | | | | |
| 12 | `openrig-borrowings/E7` | **One config file sets the models, and the page edits it** | You save a model on the Settings tab, it goes to the config file, and the next new team lead runs on it. A second host that starts with a copy of the file shows the same values. An unlisted model or an unknown field is refused with the cause. |  | pending |
| 13 | `openrig-borrowings/E7` | **The repo list limits which repos a task may name** | With a list in the config file, saved from the page or by hand, a task that names another repo starts nothing and says why. A listed repo still needs your message or your press. |  | pending |
| 14 | `openrig-borrowings/E7` | **New team leads start their sub agents on your default model** | A built-in sub agent of a new team lead runs on the sub agent model of the config file, unless a work folder file names another. It gets no role prompt of the team lead. |  | pending |
| | **`openrig-borrowings/E2` - Engineer asks.** Each question waits for you until it closes. | | | | |
| 15 | `openrig-borrowings/E2` | **An Escalate answer opens an item that you can answer** | An orchestrator answer that starts with `Escalate:`, also to a blocker, appears as an item on the page, and on Telegram for a job with a chat. Your answer closes it. An open question or grant item keeps the studio awake for up to 8 hours. |  | pending |
| 16 | `openrig-borrowings/E2` | **Every item closes with one reason and keeps a record** | You see each closed item with its reason, time, and answer. This covers gate, question, board post, and grant items. |  | pending |
| 17 | `openrig-borrowings/E2` | **A team lead that ends asks you** | A team lead whose process ends by itself with work open gives one item that names it. A host stop or a studio stop gives none. |  | pending |
| | **`openrig-borrowings/E3` - Day report.** Code tells you what happened. | | | | |
| 18 | `openrig-borrowings/E3` | **A day report on the web page** | The page shows what ran, what was sent without you, what waits, and each source that could not be read. No model runs. |  | pending |
| 19 | `openrig-borrowings/E3` | **The day report reaches Telegram once a day** | At the set time, or at the next host start, the host sends one report to Telegram. A host restart sends none twice. A studio stop during a send can send one again. |  | pending |
| | **`openrig-borrowings/E4` - Team lead view.** You see what a team lead did. | | | | |
| 20 | `openrig-borrowings/E4` | **The page shows the own session of a team lead** | The conversation of a team lead shows its own messages, tool calls, and results, with vault values redacted. Only the coding harness adapter parses the file. |  | pending |
| 21 | `openrig-borrowings/E4` | **Each team lead shows a true state with its age, context, and cost** | Each row shows working, stopped since a time, done, lost link, or unknown, with one line. Context use and cost show a figure or unknown. |  | pending |
| | **`openrig-borrowings/E5` - Done check.** Met means that a check passed. | | | | |
| 22 | `openrig-borrowings/E5` | **A job with a check shows met only after the host ran it** | With a `Check:` line in your `Goal:` message, the host runs the command with no secrets and shows met only when it passed. A check on a job with no repo starts nothing and says why. |  | pending |
| 23 | `openrig-borrowings/E5` | **Your goal words arrive with each stop** | The orchestrator reads the words of your `Goal:` message with each stop of the job. |  | pending |
| 24 | `openrig-borrowings/E5` | **A silent stop is reported once** | A team lead idle for 30 minutes, not done and with no open item, gives you one item. It names an open blocker thread of that team lead. A studio stop gives none. |  | pending |
| | **`openrig-borrowings/E6` - Team file.** A colleague starts the same job. | | | | |
| 25 | `openrig-borrowings/E6` | **A bad team file fails with the exact reason** | A file with an unknown field or a policy field loads nothing and names the fault. So does a goal with a `secret:` or `repo:` word, or a line that starts with `Check:`. |  | pending |
| 26 | `openrig-borrowings/E6` | **A confirmed card starts the job of a team file** | The card shows the whole goal, and each repo, secret name, and model of the job. Only a confirm with its hash starts the job. |  | pending |
