# Slices: openrig-borrowings-phase-2

Gate 4a for epics E7 and E2 to E6. The rows are in build order.

Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

Rubrics path: `.cobuilder/rubrics/openrig-borrowings-phase-2/`.

## Program slices

| # | Epic | Slice | Ends with | Score | State |
|---|---|---|---|---|---|
| | **`openrig-borrowings/E7` - Web settings.** You set models and repos on the web page. | | | | |
| 1 | `openrig-borrowings/E7` | **The page sets the models for new sessions** | You save a team lead model on the Settings tab and the next new team lead runs on it. The orchestrator model applies at the next host start. A model that the list does not hold is refused with the cause. A restored team lead keeps its saved model. |  | pending |
| 2 | `openrig-borrowings/E7` | **The repo list limits which repos a task may name** | With a list on the page, a task that names another repo starts nothing and says why. A listed repo still needs your message to name it. |  | pending |
| 3 | `openrig-borrowings/E7` | **New team leads start their sub agents on your default model** | A built-in sub agent of a new sandboxed team lead runs on your model, unless a work folder file or a workflow script names another. |  | pending |
| | **`openrig-borrowings/E2` - Engineer asks.** Each question waits for you until it closes. | | | | |
| 4 | `openrig-borrowings/E2` | **An Escalate answer opens an item that you can answer** | An orchestrator answer that starts with `Escalate:` appears as an item on the page, and on Telegram for a job with a chat. Your answer reaches the orchestrator and closes it. |  | pending |
| 5 | `openrig-borrowings/E2` | **Every item closes with one reason and keeps a record** | You see each closed item with its reason, time, and answer. A repeat of the same ask opens a new item. |  | pending |
| 6 | `openrig-borrowings/E2` | **A team lead that ends asks you** | A team lead whose process ends by itself with work open gives one item that names it. |  | pending |
| | **`openrig-borrowings/E3` - Day report.** Code tells you what happened. | | | | |
| 7 | `openrig-borrowings/E3` | **A day report on the web page** | The page shows what ran, what was sent without you, what waits, and each source that could not be read. No model runs. |  | pending |
| 8 | `openrig-borrowings/E3` | **The day report reaches Telegram once a day** | At the set time the host sends one report to Telegram. A host restart sends none twice. |  | pending |
| | **`openrig-borrowings/E4` - Team lead view.** You see what a team lead did. | | | | |
| 9 | `openrig-borrowings/E4` | **The page shows the own session of a team lead** | The conversation of a team lead shows its own messages, tool calls, and results, with vault values redacted. |  | pending |
| 10 | `openrig-borrowings/E4` | **Each team lead shows a true state with its age, context, and cost** | Each row shows working, stopped since a time, done, lost link, or unknown, with one line. Context use and cost show a figure or unknown. |  | pending |
| | **`openrig-borrowings/E5` - Done check.** Met means that a check passed. | | | | |
| 11 | `openrig-borrowings/E5` | **A job with a check shows met only after the host ran it** | With a `Check:` line in your `Goal:` message, a sandbox host runs the command with no secrets and shows met only when it passed. |  | pending |
| 12 | `openrig-borrowings/E5` | **Your goal words arrive with each stop** | The orchestrator reads the words of your `Goal:` message with each stop of the job. |  | pending |
| 13 | `openrig-borrowings/E5` | **A silent stop is reported once** | A team lead idle for 30 minutes, not done and with no open item, gives you one item. |  | pending |
| | **`openrig-borrowings/E6` - Team file.** A colleague starts the same job. | | | | |
| 14 | `openrig-borrowings/E6` | **A bad team file fails with the exact reason** | A file with an unknown field, a policy field, or a `secret:`, `repo:`, or `Check:` line in its goal loads nothing and names the fault. |  | pending |
| 15 | `openrig-borrowings/E6` | **A confirmed card starts the job of a team file** | The card shows the whole goal, and each repo, secret name, and model of the job. Only a confirm with its hash starts the job. |  | pending |
