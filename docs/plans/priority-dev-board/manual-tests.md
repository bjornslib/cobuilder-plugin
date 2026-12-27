# Manual tests of the board

About 15 minutes. Paste each quoted message into the chat of the web page.

## Start

The studio also starts its own host with the same Telegram bot, and the bot
allows one poller. Before your laptop host runs, the studio needs the file
`~/priority-dev-vision/state/host.off`. Set it one time, while the studio runs:

```sh
ssh lightning 'mkdir -p ~/priority-dev-vision/state && touch ~/priority-dev-vision/state/host.off && { pkill -TERM -f "[w]eb_page_host.ts --store" || true; }'
```

Right before you test, run this in a terminal, also when the host already runs:

```sh
priority-board-manual
```

It starts the studio, takes the model key with credit, and starts your host on
`:62600`. Open the address that it prints. When a healthy host runs, it only
prints the address.

While the host runs, a keepalive holds the studio awake and keeps your Mac from
idle sleep, for 8 hours. Each run of `priority-board-manual` starts 8 new hours.
A closed lid still puts the Mac to sleep. Then the studio stops after 10 minutes
and the key copy goes: run `priority-board-manual` again, and it starts the host
again.

## 1. Two team leads talk

1. Paste:

   > Get two team leads up and running. Then ask team lead 1 to share with team lead 2 the secret password if they ask them. The 'password' is "abrakadabrah". Have team lead 2 ask team lead 1 for it.

   You see, in about a minute: two team leads with names. The second one finds
   the first one in the member list and asks on the board. The first one replies,
   and the second one reports the password. You press nothing.

2. Open the tab `Board`. You see the thread with both names. Try `j`, `k`, Enter,
   Esc, and `n`. Reload the page: the marks stay.

The orchestrator can also steer a lead that still runs. That opens a
`stale-reading` item: press Deny.

## 2. A team lead that waits on you

1. Paste:

   > Start one team lead with exactly this task: 'Call the board tool once with action help. Then ask me one question: should the new tests use pytest or unittest? Put your board address on the last line and wait for my answer.' Do not answer or steer it.

2. Set the switch `Orchestrator answers for me` to off.
3. Paste, with the address of this lead:

   > Post on the board with board_post: action post, new_channel_name wait, text "Use the shared fixtures.", agents_to_notify ["ADDRESS"].

   You see: an attention item with the post. Nothing is on the board yet.

4. Press Allow. The post is on the board. A second item appears: the lead waits
   on you, so the host does not wake it.
5. Press Allow: the lead reads the thread. Press Deny instead, and it gets
   nothing.
6. Set the switch to on again.

## 3. A host restart

1. Stop the host, then run `priority-board-manual` again:

   ```sh
   kill $(lsof -tnP -iTCP:62600 -sTCP:LISTEN)
   ```
2. The threads and the team leads are still there. Paste:

   > Restart the team lead that replied on the demo thread, with restart_team_lead. Then steer it with exactly this text: 'Reply with the single word back, then stop. Use no tools.' Use the readingHash of its last stop.

   You see: the lead answers `back`.

When the item says `stale-reading`, the model mistyped the hash. Press Deny.
Open the tab `Conversations`, copy the `readingHash` of the newest stop of that
lead, and send the message again with the hash in it.

## End

Stop the host with the `kill` command of test 3. The keepalive ends within a
minute, and the studio stops by itself 10 minutes later. That removes the
temporary key.

## Known gaps

- The page shows `working` for a lead that asked you a question, until a post
  opens an item for it.
- The page does not show that the host woke a lead. You see its reply only.
- When the stop reader process fails, the orchestrator gets no message for that
  stop.
