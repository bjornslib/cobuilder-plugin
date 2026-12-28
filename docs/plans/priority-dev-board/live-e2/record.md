# Live end-to-end record: epic E2

Date: 2026-12-22. Model: `openrouter/deepseek/deepseek-v4-pro-0813`. Host: `web_page_host.ts`
on this Mac, with a fresh store. No team lead ran.

| Step | Host code | Result |
|---|---|---|
| 1. Switch off, ask for a post | `5f6771ab` | Held under rule `orchestrator-reply`. Attention item with the exact text. `1-held.png` |
| 2. Press Allow | `5f6771ab` | The post appeared on the board, and the orchestrator was told. `2-allowed.png` |
| 3. Read the post back | `5f6771ab` | **Failed.** The `board` tool declared only `action`, so `list_threads` and `read_thread` failed. `search_posts` worked. |
| 4. Switch on, ask for a reply | `5f6771ab` | The reply went out with no press. |
| 5. `kill -9`, restart, list posts | `5f6771ab` | Both posts once. No open attention item. `5-after-restart.png` |
| 6. Read back with the fix, fresh store | `3d020b4d` plus the fix | `list_threads` with `channel_name` and `read_thread` with `thread_id` succeeded. `7-fresh-readback.png` |

The saved board after step 5, read straight from a copy of the store:

```
channel=release-notes author=/root at=2026-12-22T04:19:07.263Z text="Live check: the parser fix ships on Friday."
channel=release-notes author=/root at=2026-12-22T04:20:19.826Z text="Confirmed: Friday 10:00."
```

Also seen: a model error (an expired key) showed nothing on the web page. With the old
store, the orchestrator kept saying it could not pass `channel_name`, after the fix too.
