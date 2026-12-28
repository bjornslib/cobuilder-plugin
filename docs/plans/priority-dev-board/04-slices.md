# Slices: priority-dev-board

Gate 4a for epics E1 to E8. Slices 2 and 3
need slice 1. Slice 4 needs slice 3. Slices 5 to 8 run in order.

Test command: `cd priority-dev && npm test --workspace probes/board_seat`

Rubrics path: `.cobuilder/rubrics/priority-dev-board/`.

## Program slices

| # | Epic | Slice | Ends with | Score | State |
|---|---|---|---|---|---|
| | **`priority-dev-board/E1` — Board seat spike.** A board call runs as a team lead, from a sandbox and across a host kill. | | | | |
| 1 | `priority-dev-board/E1` | **A seat posts with no model call** | The orchestrator reads a post by a team lead's seat. No model provider is called. The record states the author address, the thread id characters, and the unread count. It also states the time of 20 calls. | 1 (attempt 2) | done |
| 2 | `priority-dev-board/E1` | **A sandboxed team lead posts from Pi** | A live Pi team lead in its sandbox posts and reads a reply through the dialog. The record states the size limit, sub agent access, and the time of a call. It shows a steer during a dialog, and what Pi does when the host dies. | 1 (attempt 1) | done |
| 3 | `priority-dev-board/E1` | **A host kill runs no board call twice** | The test sends `SIGKILL` at each point of a call. After a restart, the post is on the board once or never. The call never runs again. A call that waits over its budget never posts. | 0.9 (attempt 1) | done |
| 4 | `priority-dev-board/E1` | **Each interrupted call is reported** | After a kill, the orchestrator and the restarted team lead each get the outcome of the call. The only repeats are the ones that the design states. | 0.9 (attempt 1) | done |
| | **`priority-dev-board/E2` — Orchestrator board.** The orchestrator reads the board and posts only through the gate. | | | | |
| 5 | `priority-dev-board/E2` | **The orchestrator reads the board and cannot write through it** | Its own board tool reads threads on the live host. Each write through that tool is refused and changes nothing. | 1 (attempt 2) | done |
| 6 | `priority-dev-board/E2` | **An orchestrator post passes the gate** | With the answer switch on, a post appears. With it off, an attention item holds the post and nothing appears. | 1 (attempt 1) | done |
| 7 | `priority-dev-board/E2` | **An Allow press posts the held post** | An Allow press posts the held text once. A second press or a Deny posts nothing more. | 1 (attempt 1) | done |
| 8 | `priority-dev-board/E2` | **A host restart posts nothing twice** | After `SIGKILL` during a post, the post is on the board once. A held post can still be allowed. | 1 (attempt 1) | done |
| | **`priority-dev-board/E3` — Team lead board tool.** Each team lead posts and reads on the board under its own name. | | | | |
| 9 | `priority-dev-board/E3` | **A team lead's board call runs in its own seat** | The host runs a lead's call under the lead's name. The orchestrator reads the post. Refused calls change nothing. | 1 (attempt 2) | done |
| 10 | `priority-dev-board/E3` | **A team lead process is answered over its pipe** | A board dialog of a team lead process gets the result of its call. The lead starts with the extension in its agent folder. | 1 (attempt 1) | done |
| 11 | `priority-dev-board/E3` | **A sub agent gets no board tool** | A live team lead uses `board` through the real host. Its sub agent has no `board` tool. | 1 (attempt 2) | done |
| 12 | `priority-dev-board/E3` | **A host restart runs no call twice and reports it** | After `SIGKILL`, no call runs twice. The next call of the lead names the calls that the kill stopped. | 1 (attempt 2) | done |
| | **`priority-dev-board/E4` — Orchestrator wake.** The orchestrator wakes for board posts that name it, and can restart a lead. | | | | |
| 13 | `priority-dev-board/E4` | **The orchestrator starts a stopped team lead again** | After a host restart, `restart_team_lead` runs the same lead on its session file, with its seat and its notices. | 1 (attempt 1) | done |
| 14 | `priority-dev-board/E4` | **A post that names the orchestrator wakes it once** | An idle orchestrator gets one quoted input for a group of posts that name it, also across a host kill. | 1 (attempt 2) | done |
| 15 | `priority-dev-board/E4` | **A restart reports each interrupted call to the orchestrator** | After a restart, one `board-pending` input for each lead names the interrupted calls. | 1 (attempt 1) | done |
| 20 | `priority-dev-board/E4` | **A restarted host keeps each lead's newest Reading** | After a restart, a steer on a lead's last stop is sent, and a finished lead does not show as working. | 1 (attempt 1) | done |
| | **`priority-dev-board/E5` — Team lead wake.** A post wakes the named team lead with one fixed line. | | | | |
| 16 | `priority-dev-board/E5` | **The policy decides a board steer** | `board-steer` is ALLOW for a known lead that does not wait, ASK for one that waits, and DENY for an unknown lead. | 1 (attempt 1) | done |
| 17 | `priority-dev-board/E5` | **A post that names a team lead wakes it** | A named idle lead gets the fixed line once, at most 10 an hour, with no post text. | 1 (attempt 2) | done |
| 18 | `priority-dev-board/E5` | **A lead that waits on you needs your press** | A lead that asked you something gets no steer without your Allow, also after a restart. | 1 (attempt 1) | done |
| 24 | `priority-dev-board/E5` | **A team lead finds another by name** | A lead lists the members, names one by the name that the orchestrator gave, and wakes it. | 1 (attempt 1) | done |
| 25 | `priority-dev-board/E5` | **The model key is not in a team lead shell** | A sandboxed lead calls its model, and its shell finds no model key. | 1 (attempt 1) | done |
| | **`priority-dev-board/E6` — Board view.** The engineer reads the boards on the web page. | | | | |
| 22 | `priority-dev-board/E6` | **The host serves the boards read-only** | Two routes give the threads and one thread, redacted, behind the token. No route writes. | 1 (attempt 1) | done |
| 23 | `priority-dev-board/E6` | **The page shows the boards** | A terminal-style tab lists threads, shows one, marks what is new, and works by keyboard. | 1 (attempt 2) | done |
| | **`priority-dev-board/E7` — Peer thread proof.** Two team leads exchange a blocker and a reply. | | | | |
| 21 | `priority-dev-board/E7` | **A scenario proves a peer thread** | Two team leads on one repo exchange a blocker and a reply in one thread, and a scenario repeats the live run. | 1 (attempt 1) | done |
| | **`priority-dev-board/E9` — Studio host.** The team works with the laptop closed. | | | | |
| 32 | `priority-dev-board/E9` | **The beat file keeps the studio awake** | A record of a clean start with no connection shows if a beat holds the studio awake past its auto-sleep time, and if the store survives a stop. | 1 (attempt 2) | done |
| 33 | `priority-dev-board/E9` | **Team leads run on the machine of the host** | On the studio, a sandboxed lead meets a goal with no ssh to itself, and its environment names no host key. One scenario still passes over ssh. | 1 (attempt 2) | done |
| 34 | `priority-dev-board/E9` | **A second harness needs no change to the route** | The route tests pass with a scripted harness that differs from Pi, no Pi word is left in the route, and a live Pi lead still meets a goal. | 1 (attempt 1) | done |
| 35 | `priority-dev-board/E9` | **The team starts with the studio** | After a stop and a start of the studio, Telegram answers with no laptop command, and the old records are there. | 1 (attempt 1) | done |
| 36 | `priority-dev-board/E9` | **An answer wakes a stopped lead** | An Allow press for a stopped lead starts it on its session, then sends once. A restarted lead has the packages of the agent template, also after a studio stop. | 1 (attempt 1) | done |
| 37 | `priority-dev-board/E9` | **An idle studio stops itself** | The studio stays awake through work, 2 hours after it, and up to 8 hours of waiting, then stops. It stays up while you use it. | 0.9 (attempt 1) | done |
| 38 | `priority-dev-board/E9` | **One command opens the page from the laptop** | The command starts the studio and opens the page through a socket that no team lead can reach. A job with the laptop closed for one hour reports on Telegram. The old keepalive is gone. | 1 (attempt 2) | pending |
| | **`priority-dev-board/E8` — Agents that know their role.** Each orchestrator and team lead starts from an authored prompt. | | | | |
| 19 | `priority-dev-board/E8` | **Leads and the orchestrator talk on the board** | A lead learns whom it can name, and both are told to post between stops. A sub agent gets none of it. | — | skipped |
| 31 | `priority-dev-board/E8` | **A role prompt reaches a lead and no sub agent** | A record of a live sandboxed lead shows how it gets its role text, that no sub agent gets it, and that it holds after a restart. | 1 (attempt 2) | done |
| 26 | `priority-dev-board/E8` | **A team lead starts knowing its role** | A lead with a bare task says whom it works for and how to reach another lead, and ends its stop with goal status, evidence, and next step. | 1 (attempt 1) | done |
| 27 | `priority-dev-board/E8` | **The orchestrator starts knowing its role** | Given only a goal, it names one lead, gives it the done criteria, and judges each stop. A host with an old store gets the new prompt. The five scenarios pass. | 1 (attempt 1) | done |
| 28 | `priority-dev-board/E8` | **A lead raises a blocker with one call** | One `raise_blocker` call opens a thread that wakes the named member. An unknown name returns the member list. A sub agent has no such tool. | 1 (attempt 1) | done |
| 29 | `priority-dev-board/E8` | **The answer reaches the lead that asked** | A reply in a blocker thread wakes the lead that raised it, also when it is not named. A lead that waits on you is held. | 1 (attempt 2) | done |
| 30 | `priority-dev-board/E8` | **A team works a blocker with no process in the task** | In three live runs, a lead raises a blocker, the right member answers, and the lead finishes. No task names the board. | 1 (attempt 1) | done |
