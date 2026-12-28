# Slice 38 record: one command opens the page, and a job runs with no laptop

Run on 2026-12-28 on the studio `agencheck-voice`. The models were
`deepseek/deepseek-v4-pro-0813` and `z-ai/glm-5.4` through OpenRouter. Telegram
was the stand-in `serve_fake_telegram.ts` up to the closed hour, which used the
real bot. Times are UTC.

## A first hour that was not closed (commit `bafc0e10`)

The work of this run was done, but the run does not show an hour with no
connection. The `sshd` log of the studio holds logins from the Lightning gateway
inside the hour, at 04:50:31, 04:51:39, 04:51:47, 05:16:04, 05:22:22, and
05:27:55. The commands of this run did not make them. 04:50:31 and 05:16:04 match
an unlock of the laptop. Their source is not known.

Message to the orchestrator, through the stand-in, at 04:31:59:

```
Start one team lead named s38. Its task, word for word: Run the bash command: sleep 1800 . Then write report.md holding the word finished and the output of the date command, then report.
```

At 04:32:59 the lead was `working`, one `sleep 1800` process ran, and the laptop
had no `ssh` process to the studio. The last command of this run, one status
check, closed at 04:33:11. The next one opened at 05:33:27.

State at 05:33:34, from `GET /api/state`:

```
04:31:59 engineer                  Start one team lead named s38. ...
04:32:00 orchestrator-to-engineer  The team lead s38 is running on the task.
05:02:20 team-lead                 Done. Ran `sleep 1800`, then wrote `report.md` containing "finished" and the date output.
05:02:20 orchestrator-to-engineer  The goal is met: report.md holds "finished" and the date output.
lead s38: status done, turnRunning false; attention: []
```

`report.md` of the job:

```
finished
Mon Dec 28 05:02:11 UTC 2026
```

The Telegram stand-in received the report:

```
sent 4242: The goal is met: report.md holds "finished" and the date output.
```

## A second hour with logins inside it (commit `ffdc8c7c`)

From 06:20:49 the run held no command of its own, and a watcher on the laptop saw
no `ssh`, `scp`, or `sftp` process to Lightning. The `sshd` log still holds 17
logins between 06:21:32 and 07:08:25. This hour does not count.

## What makes those logins

Every login since the start of the studio came from one address,
34.170.157.71, with one key, `SHA256:3KxJ...rTBYQ`. That is the only key in
`/lightning/authorized_keys`, and it is accepted only from a list of gateway
addresses. No login failed. `~/.ssh/authorized_keys` and `authorized_keys2` of
the studio user are absent. `sshd` allows a password on port 2222; the port was
not reachable from the laptop at the outbound address of the studio.

A login that was caught in a quiet window, at 07:30:36, ran
`eval "${LAI_EXECUTE_SCRIPT}"` with the script `litterm --json`, which lists the
terminal sessions of the studio. The gateway serves anyone who holds the
Lightning account or the key, so these facts do not name the client behind a
login.

## A third hour that was not closed either (commit `465703da`)

Found after this run: Safari on the laptop held a connection to the browser
editor of the studio through this hour, and through the two hours before it. The
engineer found the Safari tab and closed it at about 09:34. So no hour above had
every connection of the laptop closed. The watchers missed it, because the web
watcher listed only some Lightning host names.

The output of the third hour follows, as recorded then.

Message to the orchestrator, through `POST /api/answer`, at 07:37:53. The host
used the real Telegram bot.

```
Start one team lead named s38c. Its task, word for word: Run the bash command: sleep 1800 . Then write report.md holding the word finished and the output of the date command, then report.
```

The last command of this run ended at 07:38:38. The next one opened at 08:39:20.

The `sshd` log of the studio from 07:38:39, with the address as logged:

```
Dec 28 07:39:10 sshd[78033]: Accepted publickey for zeus from 34.170.157.71 port 28674
Dec 28 08:39:20 sshd[97662]: Accepted publickey for zeus from 34.170.157.71 port 28672
```

The login at 07:39:10 ran `litterm --json`. The login at 08:39:20 is the check
that reads this result. So the studio had no login from 07:39:10 to 08:39:20.

Three watchers ran on the laptop, and printed nothing but their status lines. The
web watcher covered 58 minutes of the hour, from 07:40:56; a list of the
connections at 07:40:41 also showed none to those addresses.

| Watcher | What it logs | Hits from 07:38:40 to 08:39:09 |
|---|---|---|
| processes | each new `ssh`, `scp`, or `sftp` process to Lightning | none |
| port 22 | each new TCP connection to port 22 | none |
| web | each TCP or UDP connection to the addresses of `lightning.ai`, its `platform` and `api` hosts, and `litng.ai`, from 07:40:56 | none, after one test connection at 07:41:02 |

The editor client of the section below was still connected at the end of this
hour (`"status":"alive"` at 08:39:20).

State at 08:39:20:

```
07:37:55 orchestrator-to-engineer Team lead s38c started on its task.
08:08:27 team-lead Done.
08:08:27 orchestrator-to-engineer The goal is met—report.md holds "finished" and the date output as required.
lead s38c: status done, turnRunning false; attention: []
```

`report.md` of the job:

```
finished

Mon Dec 28 08:08:17 UTC 2026
```

## The editor client: Safari on the laptop (first hour)

The browser editor of the studio had a client from 04:28:08, two minutes after
the start, through the whole hour:

```
2026-12-28 04:28:08.716 [info] [<unknown>][c5db500a][ManagementConnection] New connection established.
2026-12-28 04:28:11.715 [info] [<unknown>][aa5efa5f][ExtensionHostConnection] New connection established.
{"status":"alive","lastHeartbeat":1798435984680}
{"status":"alive","lastHeartbeat":1798436044680}   (47 s later)
```

The engineer first stated that no browser tab was open on the laptop, and later
found the Safari tab. After he closed it, the editor answered
`{"status":"expired"}` at 09:35 with no open editor socket. The idle guard counts
this heartbeat as use, so it does not stop a studio while such a client stays.

## The command (commit `cdf8de96`, 05:36)

`tools/machines/lightning_studio/open.sh` on the laptop:

```
Open the web page: http://127.0.0.1:62600/#token=<hidden>
Ctrl-C closes the tunnel.
```

Through the tunnel:

```
page: HTTP 200, 4986 bytes
state with token: HTTP 200
state without token: HTTP 401
listener on the laptop: ssh 127.0.0.1:62600
```

On the studio:

```
ss -ltn | grep -c ":62600 "   -> 0
600 socket    state/web.sock
700 directory state
600 file      state/page-token
command lines that hold "#token=": 0
```

## A sandboxed lead cannot reach the page

The lead `sockcheck` ran `curl --unix-socket .../state/web.sock
http://localhost/` and then `ls -la .../state`. Its `probe.txt`:

```
curl: (7) Failed to connect to localhost port 80 after 0 ms: Couldn't connect to server
exit=7
ls: cannot access '/teamspace/studios/this_studio/priority-dev-vision/state': No such file or directory
```

The state folder is not mounted in the sandbox.

No key or token value is in this record.
