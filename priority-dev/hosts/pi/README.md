# priority reader for Pi and OMP

This package reads each stop of a live Pi or OMP session with the priority-dev
interpreter, and shows each reading as a card in a pane at the right. One
package serves both hosts. It reads the same card text as the Claude Code
plugin. Nothing reaches the session without your press.

## Install

Run the install from the repository root. `hosts/pi/core` is a committed copy
of `priority-dev/core`, so the install needs no link.

Pi (project install, kept in `.pi/settings.json` of the folder you run it in):

```
pi install ./priority-dev/hosts/pi -l
```

OMP:

```
omp plugin link ./priority-dev/hosts/pi
```

The package needs `uv` on the path. It runs `uv run priority read` in your
priority-dev checkout.

## Settings

Create `~/.config/cobuilder-priority/settings.json`. The package reads it at
each stop, so an edit takes effect at the next stop.

```json
{
  "priority_dev_dir": "/path/to/priority-dev",
  "program": "probes/programs/gepa-armC3s-seeded-budget5-seed7.json",
  "timeout_seconds": 180,
  "llm_api_key": ""
}
```

| Key | Use |
|---|---|
| `priority_dev_dir` | The priority-dev checkout. Required. The CLI runs here. |
| `program` | The saved program, such as D1. Required. A relative path starts at `priority_dev_dir`. |
| `timeout_seconds` | The limit for each CLI command. The default is 180, and the limit is 600. |
| `llm_api_key` | Optional and secret. Without it, the CLI reads `priority-dev/.env`. |

If `priority_dev_dir` or `program` is empty, a stop gives a failed card that
names this file.

## Use

1. Run `/priority-on`. The reader is on for this session only. The pane
   opens with the focus left in the editor, so you can type at once. Press
   `alt+p` (`alt+shift+r` in OMP) to focus the pane. In Pi, a left click on
   the pane also focuses it. The bottom border of the pane names the move that
   applies now: `alt+p or click: focus`, then `esc: back to editor`. In the OMP
   widget it reads `alt+shift+r: open card`, and in the OMP card `esc: close`.
2. Work as usual. At the end of each turn the package runs one
   `priority read` command. The status line shows the reading number and
   `running…`, then `ready`, `needs you`, or `failed`.
3. The card shows the summary, the proposed steps, and the draft block. Select
   steps, then press `s` to send the draft as your own message, or `e` to put
   it in the prompt box. A card that a prompt made stale does not send.
4. Run `/priority-off` to stop and close the pane. Run `/priority-pane` to
   open the pane again, with the focus left in the editor. In OMP the card is
   a modal, so `/priority-pane` opens it focused.

| Key | Action |
|---|---|
| `alt+p` in Pi, `alt+shift+r` in OMP | Open the pane and focus it, or focus the open pane. OMP keeps `alt+p` for its task-model picker and `alt+shift+p` for its plan-mode toggle. |
| Left click on the pane (Pi) | Focus the pane. The click selects no row, and the mouse wheel still scrolls the chat. |
| `esc` | In a focused pane, give the focus back to the editor. In an open pane that has no focus, hide the pane. Only a key press counts, not a release or a repeat. |
| `PgUp`, `PgDn` | Scroll the body of the focused pane. The header and the key row stay. |
| `1`–`9`, `space`, `enter`, `↑`, `↓` | Toggle a step, or pick an option of a question. `enter` on a History row opens that older card. |
| `o`, `n` | Type an answer under Other, or write a note on the card. A cancelled dialog changes nothing. |
| `s`, `e` | Send the draft, or put it in the prompt box. In OMP, both close the card so that you can type. |
| `r`, `w` | Mark the card Right or Wrong. |
| `m`, `h` | Fold the summary, or go to the History rows. `h` on an older card returns to the live card. |

After each reading, the notify band above the editor shows one line for each
notify step, three at most, then `+<k> more in the pane`. While the pane is
closed, the band also shows one line for the newest reading. A reading that is
done, is not an abstain, and needs you also raises one warning toast. A prompt
clears the status line and the notify lines.

Readings and marks are kept in the session file as `priority.reading` and
`priority.mark` entries, so a reload shows them again on the branch you are on.
A stop that a reload cut off gives a failed card.

When the host draws no overlay (RPC mode), the notify band shows the short
line of the newest reading, and `/priority-pane` opens a menu. The menu lists
the steps, `Send`, `Edit`, `Right`, `Wrong`, and `Note`, and a decide step
opens one dialog for each question.

## Layout

The root holds `index.ts`, `engine_ports.ts`, the vendored `core/`,
`package.json`, and this file. Each other file sits in one capability folder,
with its test beside it:

| Folder | Job |
|---|---|
| `stop_reading/` | The stop event, the `priority_read` tool, and the reload of a branch |
| `reader_pane/` | The pane, its keys, its status line, and the settings |
| `question_hold/` | The held question, its card, its dialogs, and its file |
| `draft_sending/` | Send and Edit of the draft, the marks of a session, and the dialog guard |
| `test_support/` | The fake host and the helpers that the tests share |

`dialog_guard.ts` sits in `draft_sending/` because `reader_actions.ts` there
imports it, and `question_hold/` already holds 7 code files, the cap. Both
`reader_pane/` and `question_hold/` import it too.
`fallback_menu.ts` sits in `question_hold/` because `reader_pane/` is at the
7-file cap. Only `reader_pane/reader_pane.ts` imports it.

A test of the whole package, such as `index.test.ts`, stays at the root.

## Test

```
cd priority-dev && npm install --legacy-peer-deps --no-save --no-package-lock
npm test --workspace hosts/pi
```

After a change in `priority-dev/core`, run `npm run sync-core` in
`priority-dev`. A core test fails on any difference between the core and this
copy.
