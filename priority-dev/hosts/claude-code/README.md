# cobuilder-priority

An opt-in mod. It reads each stop of a live Claude Code session with the
priority-dev interpreter, and shows each reading in a side pane. You mark
each reading right or wrong, with a note, and you can send the steps you
choose to the session. The marks stay on this machine. Nothing reaches the
session without your press. ADR-0051 holds the decision.

## Install

From the repository root:

```
/plugin marketplace add ./priority-dev
/plugin install cobuilder-priority@priority-dev
```

If you installed `cobuilder-priority@cobuilder-plugin`, install again under
this new key. The old installation is not migrated. Then run
`/cobuilder-priority:install` to set the reader options after a dry run.
You can change them later in `/config`.

| Setting | Use |
|---|---|
| `priority_dev_dir` | The priority-dev checkout. The priority-dev CLI (`priority`) runs here through `uv run`. |
| `program` | The saved program, such as D1. A relative path starts at `priority_dev_dir`. |
| `timeout_seconds` | The limit for each CLI command. The default is 180, and the limit is 600. |
| `llm_api_key` | Optional and secret. Without it, the CLI reads `priority-dev/.env`. |

## Use

1. Run `/priority-on`. The reader is on for this session only, and the pane opens.
2. Work as usual. At each stop, the mod runs `priority digest`, then
   `priority interpret --digest current`. The Stop hook returns at once, and
   the status line says when a reading is ready.
3. On the newest card, press `1`–`9` to select steps, and answer any
   question. The draft block shows the exact text.
4. Press `s` to send the draft as your prompt, or `e` to put it in the
   prompt box and edit it first.
5. Press `r` or `w` to mark the card. Type a note in the Note row under the
   keys. Press `m` to close or open the agent summary.
6. Run `/priority-off` to stop. Run `/priority-pane` to open the pane again.

The keys work while the pane has the focus. Press ctrl+x tab to move the
focus to the pane.

The header, the key row, and the Note row stay at the top of the pane. Scroll
the pane to move the cards under them. A new reading opens at the top.

## Agent questions

With the reader on, an `AskUserQuestion` call from the main loop opens in the
pane. The dialog does not open. Each question shows its number, its text, its
header, and its options with their descriptions. Each question has one Other
input.

1. Press an option to select it. A multi-select question takes several options.
2. Type in Other to replace the picks of that question.
3. Press `s` when every question has an answer. Send returns the answers to
   the agent.

The reading of the question fills in under the card when it is ready. The
reading never changes your picks, and a slow reading does not delay Send. Send
stores your answers on the reading's mark.

A subagent call, or a call with the reader off, opens the dialog as before. If
the hold fails, the dialog opens.

## Signals

- The row above the prompt shows each `notify` message of the newest
  reading. With the pane closed, it also shows one line for that reading.
- A reading that needs you raises one toast: `Priority reader · #<n> needs you`.
- The key row under the header shows `s`, `e`, `r`, `w`, and `m`. A key that
  cannot act now is dim.
- When the agent's last message has a `Summary` part, the reading stores it as
  `agentSummary`. The pane does not show it.

Each stop with the reader on sends the transcript to the model service of
the priority-dev CLI, and costs two model calls.

## Test

```
claude plugin test priority-dev/hosts/claude-code
```

## The vendored core

`core/` in this folder is a committed copy of `priority-dev/core`, written as
real files by `npm run sync-core` in `priority-dev`. The engine follows no link
that leaves the plugin folder, so the plugin holds its own copy. Edit
`priority-dev/core`, never this copy. The copy leaves out `node_modules`,
`test_support`, and the core tests. `core/vendored_copy.test.ts` fails when the
copy differs from the source.
