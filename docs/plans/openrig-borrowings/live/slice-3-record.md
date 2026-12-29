# Live test: slice 3, the scene of 2026-12-28

Date: 2026-12-29. Host: this Mac, with the slice 3 build, on a new store and port
62712, with no Telegram. Team lead: the Lightning studio, sandboxed.

| Use | Model |
|---|---|
| Orchestrator and inspector | `nvidia/z-ai/glm-5.3-flash` |
| Team lead | `nvidia/z-ai/glm-5.3-flash` |
| Stop reader | a model that does not exist, so each reading fails |

The models are on NVIDIA, not OpenRouter, to save the engineer's credit.

## Steps

| Time | Event |
|---|---|
| 13:03:49 | The engineer asks for one team lead: write `notes.txt` with three lines. |
| 13:04:02 | The orchestrator starts the lead `notes-writer`. |
| 13:11:35 | The lead stops. The reading fails: `stop not read: ... model_error ... 404`. |
| 13:21:47 | The orchestrator tells the engineer the result. The wait is NVIDIA latency. |
| 13:21:50 | The engineer asks in plain words for a fourth line, with no tool or lead id. |
| 13:21:50 | The orchestrator steers the lead by itself. The gate allows it. |
| 13:30:42 | The lead posts a report in its lead thread. |
| 13:33:56 | The lead stops. `notes.txt` on the studio holds the fourth line. |

The engineer pressed nothing. No attention item opened.

## The lead thread on the page

Checked in a real browser at the lead's conversation. The console held no error
and no warning.

| # | Time | Kind and author | Text |
|---|---|---|---|
| 1 | 13:11 | stop, team lead `notes-writer` (not read) | I wrote notes.txt in my work folder with three short lines ... |
| 2 | 13:21 | gate | ALLOW orchestrator-reply |
| 3 | 13:21 | authorization | rule orchestrator-reply, sent |
| 4 | 13:21 | message, own orchestrator | Add a fourth line to notes.txt ... that says exactly: Reviewed by the engineer. |
| 5 | 13:30 | report, team lead `notes-writer` | I added the exact line "Reviewed by the engineer." ... |
| 6 | 13:33 | stop, team lead `notes-writer` (not read) | I added the exact line ... Goal: met ... |
