# Live check: slice 1, each stop arrives at once

Date: 2026-12-29. Host: this Mac, from the branch `design/openrig-borrowings`, on a
new store and a free port, with no Telegram. Team lead: the Lightning studio.
Models: `nvidia/z-ai/glm-5.3-flash` for the orchestrator and the team lead. The
stop reader was set to a model that does not exist, so each reading fails.

## Run 1, before the fix

| Time | Event |
|---|---|
| 10:29:07 | The engineer asks for one team lead. |
| 10:31:26 | The team lead stops. The orchestrator gets its last response in the same second, with `reading: not read yet`. |
| 10:31:26 | The orchestrator tells the engineer what the lead said. |
| 10:31:48 | The reading ends. The page shows `read`. |

The reading was a model error. `priority read` exits 0 then, with
`abstain: model_error`, so the host took it as read. A board steer to that lead
also needed a press. The scripted reader of the tests did not show this.

## Run 2, after the fix

| Time | Event |
|---|---|
| 10:40:16 | The engineer asks for one team lead. |
| 10:42:56 | The team lead stops. The orchestrator gets its last response at once and answers. |
| after | The page shows `not read`, with `priority read gave no judgement: model_error: ...`. |

The engineer pressed nothing in either run.

## Not tested live

A board wake to the lead while its reading runs. Unit tests cover it.
