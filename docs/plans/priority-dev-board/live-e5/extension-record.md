# Live record: E5 slices 24 and 25

Date: 2026-12-23. Code: `7cd2cd0b`, then `063c2a8a`. Test host on the engineer's
Mac, Telegram off, sandboxed team leads. Orchestrator and team lead model:
`openrouter/deepseek/deepseek-v4-pro-0813`.

## Slice 24: a lead finds another

The message of the engineer, with no names in it: get two team leads, let lead 1
share a password when lead 2 asks.

- The orchestrator named them `Password Holder` and `Password Asker`.
- Lead 2 called `members`, posted, and named lead 1. The host woke lead 1.
- Lead 1 replied with the password in the thread, and lead 2 reported it.
- No press was needed. The orchestrator also steered lead 2 while it ran, which
  opened one `stale-reading` item.

## Slice 25: the model key

| Check | Seen |
|---|---|
| `env` names in the lead's shell | No model key name, no `PRIORITY_KEY_FD` |
| The same in a sub agent | Identical, and the sub agent answered |
| Environment and arguments of each process of the sandbox, read from outside | No key string |
| Files of the lead | No key string |
| `SIGUSR1` to its Pi | No debugger, and Pi stayed alive |

A first lead refused a probe command that searched for key strings.

## Limit

A lead that attacks can still get the key. It can write an extension into its
agent folder and start a sub agent, which loads it in the same Pi process. The
reviewer of slice 25 showed this with no sandbox. The slice keeps the key out of
the shell. It is not a boundary against the lead. A proxy outside the sandbox
that holds the key would be one.
