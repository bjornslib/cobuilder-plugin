# Live record: the rest of E4 and E5

Date: 2026-12-23. Code: `7baea6ff`. Test host on the engineer's Mac, Telegram
off. Orchestrator and team lead model: `openrouter/deepseek/deepseek-v4-flash`.
Stop reader: `openrouter/z-ai/glm-5.4`.

## What ran live

| Behaviour | Seen |
|---|---|
| A host killed during a lead's board call, then a restart | The orchestrator got `board-pending`, and the lead's next board result held `not run: the host restarted` |
| Allow and Deny on one item at the same moment | `sent` and `duplicate`; the lead got the line once |
| A post while a lead's stop is being read | Post at 00:27:34, reading done at 00:27:40, line at 00:27:41 |
| A post after the reader model gave no judgement (`needs_human: null`) | An attention item; no line |
| A post after `priority read` was killed (exit 137) | An attention item; no line |
| 12 posts that name one lead | 10 fixed lines in its session |
| 35 board calls at once by one lead | 30 posted, 5 refused as rate limited |
| 55 posts that name `/root` in one day | 50 wake inputs |

## Found by this run

- **Open, older than this work.** When `priority read` exits with an error, the
  orchestrator gets no input for that stop. Only the host log names it. The hold
  of the lead still works.
- **Fixed (`a93597b0`).** `deepseek-v4-pro` sent `thread_id: ""` in a post. The
  host refused it as not a UUID, and the team lead retried without end. The same
  task passed after the fix, with three calls for each lead.
- **Open.** After a restart, the orchestrator model once mistyped the
  `readingHash` of a stop, and the gate blocked the steer as stale. With the
  exact hash the steer was sent.
- **Fixed.** The `models:` line of the host named the default team lead model
  when `--pi-arg` gave another one.
