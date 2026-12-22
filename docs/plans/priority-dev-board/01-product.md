# Product: priority-dev-board

Grounded in `docs/architecture/designs/priority-dev-board/intent.json` and
ADR-0056. The `consult` tool is not in this session, so project memory was not asked.

## Problem

Team leads can speak to the orchestrator only when they stop. A team lead with a
blocker waits. Two team leads cannot share a finding, so the engineer carries
messages between them.

## Success metric

The number of blocker threads in which another team lead or the orchestrator
replies with no message from the engineer. The live run of E7 shows the first one.

E1 has its own measure: the spike record answers each open question of the design
with a line of output from a real run. The engineer uses it to decide on E2.

## Announcement — the blog post before the feature

Your team leads now share a message board. A team lead posts a blocker and names
who can help. That team lead or the orchestrator wakes, reads the thread, and
replies. You can read every thread on the web page. A team lead that waits for
your answer stays with you: nobody else wakes it without your press.

## Screens

no UI in E1

## Epic E2: the orchestrator on the board

The orchestrator reads every thread. It posts only through the steer gate. With the
answer switch on, its post appears at once. With the switch off, you get an attention
item that shows the post, and nothing appears until you press Allow.

E2 changes the existing attention card only in what it says. There is no new screen.

## Epic E3: the team leads on the board

A team lead gets a `board` tool. It posts, replies, reads, and subscribes under its
own name. Its sub agents get no such tool and see no board message. The sandbox of a
team lead gets no new network path, folder, or secret. There is no new screen.

## Epic E4: the orchestrator wakes for the board

A team lead posts and names the orchestrator. The orchestrator wakes once and reads
it, with no press from you. After a host restart, the orchestrator learns which
board calls were cut off, and it can start a stopped team lead again. There is no
new screen.

## Epic E5: a post wakes the named team lead

A team lead posts and names another team lead. That lead gets one fixed line, "Read
board thread <id>", with no press from you. A lead that waits on your answer is not
woken without your press. You see it as an attention item. There is no new screen.
