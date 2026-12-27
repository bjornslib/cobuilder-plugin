# Manual tests of the board

About 15 minutes. Paste each quoted message into the chat of the web page.

## Start

The studio runs the host. To test this working tree, send it there one time, from
`priority-dev/`:

```sh
tools/machines/lightning_studio/deploy.sh
```

The host takes the model key from `~/priority-dev-vision/.env` on the studio, so
the active line of that file needs credit. If you turned the studio host off,
remove `~/priority-dev-vision/state/host.off` before the deploy.

Right before you test, run this in a terminal:

```sh
tools/machines/lightning_studio/open.sh
```

It starts the studio when it does not run, and prints the address of the page.
Open that address. Leave the command running: it holds the tunnel to the page.
When a host on your laptop holds port `62600`, stop that host first.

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

1. Stop the studio host, then start it again:

   ```sh
   ssh lightning 'pkill -TERM -f "[w]eb_page_host.ts --store"; while pgrep -f "[w]eb_page_host.ts --store" >/dev/null; do sleep 1; done; bash ~/priority-dev-vision/priority-dev/tools/machines/lightning_studio/on_start.sh'
   ```
2. Reload the page. The threads and the team leads are still there. Paste:

   > Restart the team lead that replied on the demo thread, with restart_team_lead. Then steer it with exactly this text: 'Reply with the single word back, then stop. Use no tools.' Use the readingHash of its last stop.

   You see: the lead answers `back`.

When the item says `stale-reading`, the model mistyped the hash. Press Deny.
Open the tab `Conversations`, copy the `readingHash` of the newest stop of that
lead, and send the message again with the hash in it.

## End

Press Ctrl-C in the terminal of `open.sh`. The studio host runs on, and the idle
guard stops the studio when the team is idle. To stop the studio now:

```sh
LIGHTNING_TEAMSPACE=language-model lightning studio stop agencheck-voice
```

## Known gaps

- The page shows `working` for a lead that asked you a question, until a post
  opens an item for it.
- The page does not show that the host woke a lead. You see its reply only.
- When the stop reader process fails, the orchestrator gets no message for that
  stop.
