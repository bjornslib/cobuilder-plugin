# Product: policy-deciders

Grounded in `docs/architecture/designs/policy-deciders/intent.json`,
ADR-0055, and ADR-0054. Project memory: the `consult` tool is not in this
session, so memory was not asked.

## Problem

The engineer wants the orchestrator to answer team leads for him. He cannot
turn that on or off without a hand edit of a file. Each answer passes only
fixed rules, and a rule cannot ask a faster model whether an answer is safe.

## Success metric

The engineer flips orchestrator answers with one button, and the next reply
follows the switch with no restart. A live run shows one steer allowed and one
steer denied by an HTTP decider. The number of steers that a failed decider call
sent is zero.

## Announcement — the blog post before the feature

Orchestrator answers now have a switch. Turn "Orchestrator answers for me" on,
and the orchestrator replies to your team leads. Turn it off, and each reply
waits for you. The switch edits one line of your policy file, so you can also
change it by hand. A rule of that file can now ask a decider over HTTP. The
decider says allow, ask, or deny. If the decider is slow or down, you get asked.

## Screens

- One switch in the header of the web page that the engineer approved at Gate 2b of `priority-dev-vision`. See "Interaction note" in `03-program-design.md`.
- No other screen. E2 and E3 end in host tests, a record, and command-line output.
