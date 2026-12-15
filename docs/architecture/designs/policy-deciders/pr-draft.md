# The engineer turns orchestrator answers on and off, and a policy rule can ask an HTTP decider

## Problem

The engineer wants the orchestrator to answer team leads for him. He cannot
turn that on or off without a hand edit of a file. A rule of the policy cannot
ask a faster, calibrated model whether an answer is safe.

## Why this approach

The policy file stays the one control. The host reads its own copy again when
its mtime changes, and a switch on the web page rewrites one verdict. A file
rule may carry a decider URL. `evaluate` stays pure and sync, and it returns ASK
with a decider field. The steer gate of the host calls the decider, and every
failure gives ASK. ADR-0055 holds the decision. It extends ADR-0054 and keeps
ADR-0053.

## Alternatives considered

See `intent.alternatives` and ADR-0055. In short: an async core, ALLOW on a
failed call, a host flag, a rewrite of the package source, a System One model
now, decider settings outside the rule, a decider tool for the orchestrator, and
a file watcher.

## Out of scope

- Running or training a System One model
- A change to the Pi host, the Claude Code host, or the D1 reader
- A decider for a press of the engineer
- A decider answer that lifts a DENY rule
- A Telegram switch

## Risks

- A slow decider turns replies into attention items
- A broken hand edit gives ASK for each reply
- A decider with a wrong high probability can pass a bad steer

## How this will be tested

- Table tests of `evaluate` for the DECIDE verdict
- Host tests with a fake decider for each answer and each failure
- A host test that flips the file by hand and by the switch
- A live run with the reference decider: one steer allowed, one denied

## Where to focus

- Each failure path of the decider call
- The copies of the core in the Pi and Claude Code hosts
