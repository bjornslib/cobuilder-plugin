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
  "program": "probes/programs/d1.json",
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

1. Run `/priority-on`. The reader is on for this session only, and the pane
   opens with the focus.
2. Work as usual. At the end of each turn the package runs one
   `priority read` command. The status line shows the reading number and
   `running…`, then `ready`, `needs you`, or `failed`.
3. The card shows the summary, the proposed steps, and the draft block. The
   keys to select steps and send the draft arrive with slice 13.
4. Run `/priority-off` to stop and close the pane. Run `/priority-pane` to
   open the pane again.

| Key | Action |
|---|---|
| `alt+p` in Pi, `alt+shift+r` in OMP | Open the pane and focus it, or focus the open pane. OMP keeps `alt+p` for its task-model picker and `alt+shift+p` for its plan-mode toggle. |
| `esc` | In a focused pane, give the focus back to the editor. In an open pane that has no focus, hide the pane. |
| `PgUp`, `PgDn` | Scroll the body of the focused pane. The header and the key row stay. |

When the host draws no overlay (RPC mode), the summary line of the newest
reading shows above the editor, and `/priority-pane` opens a menu of the steps.

## Test

```
cd priority-dev && npm install --legacy-peer-deps --no-save --no-package-lock
npm test --workspace hosts/pi
```

After a change in `priority-dev/core`, run `npm run sync-core` in
`priority-dev`. A core test fails on any difference between the core and this
copy.
