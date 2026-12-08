# Product: priority-dev-vision

Grounded in `docs/architecture/designs/priority-dev-vision/intent.json` and
ADR-0054. Project memory: the `consult` tool is not in this session, so
memory was not asked.

## Problem

The engineer runs many coding agents and is the only link between them. Each
agent stops and waits for the engineer, also when the answer is obvious. No
agent plans the work or hands it to another agent. The agents run on the
engineer's own machine, so the engineer must watch each one.

## Success metric

The share of team-lead stops that the orchestrator closes without the
engineer, at the same or better answer quality. The E3 score report measures
the answer quality on a labelled set of team-lead questions. A run log of the
host counts the stops that the orchestrator closed and the stops that it sent
to the engineer.

## Announcement — the blog post before the feature

You now talk to one agent, the orchestrator. Give it a goal from your phone
or the web. It hands the work to team leads that code on a cloud machine.
When a team lead stops, the orchestrator reads its last answer first. It
answers the obvious questions itself, and it asks you only about the rest. A
fixed rule checks every answer that it sends for you.

## Screens

- No UI for the spikes E1 to E4. Each spike ends in a record and a command-line output.
- E8 adds a Telegram chat and a web page. The engineer supplies their design at Gate 2b before E8 starts.
