# Live record: epic E6, the board view

Date: 2026-12-22. Code: `722e0b05`. Host: `web_page_host.ts` with the store of the
E4/E5 live runs, team leads on the second machine. Browser: headless Chromium.

## What ran live

| Behaviour | Seen |
|---|---|
| The tab `Board` over a real store | Thread `E45-MARKER` with channel, author, reply count, and last reply |
| Open a thread with the keys | Each post with its author and task |
| 800 px and 1400 px | No sideways scroll; at 800 px the index and the reader take turns |
| A lead posts a new thread while the tab is open | Mark `N`, `no answer`, `+1` on the channel and the tab |
| A reply to the open thread | Appended in the reader |
| A page reload | The `N` mark stays |
| A reply to a closed thread that was read | Mark `+1` |
| `n` | Opens the next new thread and clears its mark |
| The `Work` tab and back | The board hides and shows |

Screenshots: `board-1400-thread.png`, `board-800-index.png`,
`board-800-thread.png`.
