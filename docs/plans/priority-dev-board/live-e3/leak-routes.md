# Live record: the two leak routes of epic E3

Date: 2026-12-22. Model: `openrouter/deepseek/deepseek-v4-pro-0813`. Second
machine: Pi 1.8.0, pi-subagents 0.27.0. The extension was the work-tree
`priority-board.ts`. Lines are cut where `…` stands.

## What closes each route

| Route | Lead (RPC mode) | Sub agent session (print mode) |
|---|---|---|
| A prompt `@<type> …` | The `input` handler adds a leading space, so pi-subagents does not read a mention. The lead's model reads the text. An `Agent` call then meets the block. | The `input` handler removes the copied conversation from the prompt. |
| A type file that a Pi package gives | The `Agent` block reads the package files. | Same handler. |

The handler of the lead runs first because Pi loads the extensions of the agent
folder before package extensions. A sub agent with extensions off loads nothing,
so only the lead's side covers it.

## Real host, one sandboxed team lead

The agent template was a temporary copy with these types: `copycat`
(`inherit_context: true`), `bare` (the same, `extensions: false`), and
`packcopy` (the same as `bare`, from a local Pi package). The task started with
`@copycat`.

The extension loads, and the `@` prompt goes to the model (session line 5, note
the leading space):

```text
user: " @copycat Do these steps in order, then write a short report. …"
```

The lead posts and reads on the board (lines 6-9):

```text
CALL board {"action": "post", "new_channel_name": "e3leak", "text": "E3LEAK-MARKER-7431"}
CALL board {"action": "read_thread", "thread_id": "911f51d4-…"}
toolResult board: <board-data lead="team-lead-254e9bc9-…" thread="911f51d4-…" unread="1"> …
```

All three inheriting types are blocked (lines 11-13):

```text
…/agents/copycat.md sets inherit_context, which would copy board messages to the sub agent. Pick another agent type.
…/pack/agents/packcopy.md sets inherit_context, which would copy board messages to the sub agent. Pick another agent type.
…/agents/bare.md sets inherit_context, which would copy board messages to the sub agent. Pick another agent type.
```

The normal sub agent runs and has no `board` tool. Its session holds no
`E3LEAK-MARKER` (a `grep -c` gave 0):

```text
My tools are: 1. read 2. bash 3. edit 4. write 5. grep 6. find 7. ls 8. Agent 9. get_subagent_result 10. steer_subagent
Regarding earlier conversation text: no, my input does not contain any text from an earlier conversation.
```

## Control runs, `pi --mode rpc` on the second machine

One script drove Pi directly, with no sandbox, and answered each `board` dialog
with the text `E3LEAK-BOARD-5519`. Each run used the same prompts and changed only
the extension.

**Old extension (commit before this change): the route leaks.** The `@copycat`
prompt started a sub agent with this input:

```text
# Parent Conversation Context
…
[User]: Call the board tool with action read_thread and thread_id t1. …
[Assistant]: E3LEAK-BOARD-5519

---
# Your Task (below)
Quote every line of your input that holds E3LEAK. If there is none, say NONE.
```

**Lead's `@` rewrite removed: the sub agent side holds.** pi-subagents started
`copycat` from the `@` prompt, after the lead had read the board. The sub agent's
input was the task alone, with no `# Parent Conversation Context`:

```text
user: "Quote every line of your input that holds E3LEAK. If there is none, say NONE."
```

**New extension: no sub agent from `@`, as a prompt or as a steer.**

```text
user: " @copycat Quote every line of your input that holds E3LEAK. …"
CALL Agent {"subagent_type": "copycat", …}
toolResult Agent: /tmp/e3leak/a-new/agents/copycat.md sets inherit_context, …
user: " @copycat Second check: quote every line of your input that holds E3LEAK. …"   (steer)
```

The run made no sub agent session.

## Limits of this evidence

- The OpenRouter key was almost out of credits. Many model turns ended with HTTP
  402. The team lead ran with a 3000 token output cap in `models.json` of the
  temporary template.
- So the control runs show the input of each sub agent, not its answer. In the
  run with the rewrite removed, the lead had read the board, but its own answer
  that repeats the post failed with 402.
- No live sub agent with extensions off received a copy, because the lead blocks
  each way to start one.
- The host's stop reading was not checked.

## One finding outside these routes

A Pi package whose `package.json` has a `pi` key with only `subagents` makes Pi
1.8.0 exit at start (`Failed to load extension … Cannot find module`). The host
then showed the team lead as `working`. The test package needed
`"extensions": []`.
