# Slices: openrig-borrowings

Gate 4a for epics E0 to E8. The rows are in build order. Security slices come
first. The build starts after the board plan slices 26 to 38 and your review.

Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

Rubrics path: `.cobuilder/rubrics/openrig-borrowings/`.

## Board slices that each slice needs

A slice also needs the slices above it in its own epic.

| Slice | Board slices | Slices here |
|---|---|---|
| Slice 1 | 27, 29, 33 | none |
| Slice 2 | 36 | 1 |
| Slice 3 | 33, 34 | 1 |
| Slice 4 | 34 | none |
| Slice 5 | 36 | 1, 3 |
| Slice 6 | 34 | 4 |
| Slice 7 | 33, 34 | 3 |
| Slice 8 | 33, 34, 36 | 5, 7 |
| Slice 9 | 34, 35 | 6, 8 |
| Slice 10 | 33 | 4 |
| Slice 11 | 35 | 9, 10 |
| Slice 12 | 27, 33, 34 | 7 |
| Slice 13 | none | 2, 12 |
| Slice 14 | 34 | 12 |
| Slice 15 | 36, 37 | 2 |
| Slice 16 | 36, 37 | 15 |
| Slice 17 | 34 | 8, 16 |
| Slice 18 | none | 9, 16 |
| Slice 19 | 35, 37 | 18 |
| Slice 20 | 34 | 6 |
| Slice 21 | 34 | 8, 20 |
| Slice 22 | 33 | 3, 9, 21 |
| Slice 23 | 27 | 22 |
| Slice 24 | 37 | 16, 21, 22 |
| Slice 25 | none | 1 |
| Slice 26 | 33 | 12, 13, 22, 25 |

## Program slices

| # | Epic | Slice | Ends with | Score | State |
|---|---|---|---|---|---|
| | **`openrig-borrowings/E0` - Named grants.** A team lead gets only what you give. | | | | |
| 1 | `openrig-borrowings/E0` | **Only your starting message gives a name** | On the board branch, a name that your starting message lacks starts nothing, and the reply names it. A Board notice, a tool result, a "thanks", and a forwarded or bot message give nothing. A name in your message still reaches the team lead. |  | pending |
| 2 | `openrig-borrowings/E0` | **A press gives what your message did not name** | The page shows an item with the task, the secret names, and the repo. Allow starts that team lead once. Deny starts nothing. The peer thread scenario passes again with one press. |  | pending |
| | **`openrig-borrowings/E8` - Lead isolation.** One team lead cannot reach what belongs to another or to the host. | | | | |
| 3 | `openrig-borrowings/E8` | **Each repo job has its own clone** | A git hook or setting that one team lead writes never runs for another. No team lead can open the mirror. A repo job still pushes its branch. |  | pending |
| 4 | `openrig-borrowings/E8` | **The inspector reads only the job folder** | A team lead that rewrites its session header changes nothing that the inspector reads. The host refuses to start team leads with no sandbox. |  | pending |
| 5 | `openrig-borrowings/E8` | **An old record starts with no secret** | A team lead saved before the grant rule starts with no secret and no token, and the page names what was dropped. An old repo job does not start, and the reply says why. |  | pending |
| | **`openrig-borrowings/E1` - Team lead state.** Team leads come through a restart. | | | | |
| 6 | `openrig-borrowings/E1` | **A session file that is a link reads nothing** | A team lead that replaces its session file with a link gets an error. No text of the target reaches a model, the store, or the page. |  | pending |
| 7 | `openrig-borrowings/E1` | **A restarted team lead keeps its model** | After a host restart, a team lead starts on the model that it started with. A model that the list no longer holds starts nothing and says why. |  | pending |
| 8 | `openrig-borrowings/E1` | **A steer wakes a stopped team lead** | A steer of the orchestrator starts a stopped team lead on its session, then arrives once. No process of the old run survives. A host stop ends each process cleanly. |  | pending |
| 9 | `openrig-borrowings/E1` | **After a restart, missed work and lost steers are found** | A stop that the store never saw is read and admitted once. A run that was cut off gives one message. A lost steer is reported and can be sent again. |  | pending |
| 10 | `openrig-borrowings/E1` | **Job files survive a machine restart** | Session files, work folders, and temporary files of each team lead sit on disk in its job folder. Each team lead sees only its own. |  | pending |
| 11 | `openrig-borrowings/E1` | **The live restart report** | A report from the studio shows a restarted host that restores a team lead in the middle of a run. It states the model, the number of processes, and what was lost. |  | pending |
| | **`openrig-borrowings/E7` - Web settings.** You set models and repos on the web page. | | | | |
| 12 | `openrig-borrowings/E7` | **The page sets the models for new sessions** | You save a team lead model on the Settings tab and the next new team lead runs on it. The orchestrator model applies at the next host start. An unlisted model is refused with the cause. |  | pending |
| 13 | `openrig-borrowings/E7` | **The repo list limits which repos a task may name** | With a list on the page, a task that names another repo starts nothing and says why. A listed repo still needs your message or your press. |  | pending |
| 14 | `openrig-borrowings/E7` | **New team leads start their sub agents on your default model** | A built-in sub agent of a new team lead runs on your model, unless a work folder file names another. |  | pending |
| | **`openrig-borrowings/E2` - Engineer asks.** Each question waits for you until it closes. | | | | |
| 15 | `openrig-borrowings/E2` | **An Escalate answer opens an item that you can answer** | An orchestrator answer that starts with `Escalate:` appears as an item on the page, and on Telegram for a job with a chat. Your answer reaches the orchestrator and closes it. |  | pending |
| 16 | `openrig-borrowings/E2` | **Every item closes with one reason and keeps a record** | You see each closed item with its reason, time, and answer. This covers gate, question, board post, and grant items. |  | pending |
| 17 | `openrig-borrowings/E2` | **A team lead that ends asks you** | A team lead whose process ends by itself with work open gives one item that names it. |  | pending |
| | **`openrig-borrowings/E3` - Day report.** Code tells you what happened. | | | | |
| 18 | `openrig-borrowings/E3` | **A day report on the web page** | The page shows what ran, what was sent without you, what waits, and each source that could not be read. No model runs. |  | pending |
| 19 | `openrig-borrowings/E3` | **The day report reaches Telegram once a day** | At the set time, or at the next host start, the host sends one report to Telegram. A host restart sends none twice. |  | pending |
| | **`openrig-borrowings/E4` - Team lead view.** You see what a team lead did. | | | | |
| 20 | `openrig-borrowings/E4` | **The page shows the own session of a team lead** | The conversation of a team lead shows its own messages, tool calls, and results, with vault values redacted. |  | pending |
| 21 | `openrig-borrowings/E4` | **Each team lead shows a true state with its age, context, and cost** | Each row shows working, stopped since a time, done, lost link, or unknown, with one line. Context use and cost show a figure or unknown. |  | pending |
| | **`openrig-borrowings/E5` - Done check.** Met means that a check passed. | | | | |
| 22 | `openrig-borrowings/E5` | **A job with a check shows met only after the host ran it** | With a `Check:` line in your `Goal:` message, the host runs the command with no secrets and shows met only when it passed. |  | pending |
| 23 | `openrig-borrowings/E5` | **Your goal words arrive with each stop** | The orchestrator reads the words of your `Goal:` message with each stop of the job. |  | pending |
| 24 | `openrig-borrowings/E5` | **A silent stop is reported once** | A team lead idle for 30 minutes, not done and with no open item, gives you one item. |  | pending |
| | **`openrig-borrowings/E6` - Team file.** A colleague starts the same job. | | | | |
| 25 | `openrig-borrowings/E6` | **A bad team file fails with the exact reason** | A file with an unknown field, a policy field, or a `secret:`, `repo:`, or `Check:` line in its goal loads nothing and names the fault. |  | pending |
| 26 | `openrig-borrowings/E6` | **A confirmed card starts the job of a team file** | The card shows the whole goal, and each repo, secret name, and model of the job. Only a confirm with its hash starts the job. |  | pending |
