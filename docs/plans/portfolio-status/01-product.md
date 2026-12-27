# Product: Portfolio status

Grounded in `docs/architecture/designs/portfolio-status/intent.json`, `goal.json`, and ADR-0055.

## Problem

A client build can span five programs and three more designs, and no record holds the whole. Each plan table keeps a State cell that a person writes by hand, and the cells drift. In the AWAMS proof of value, N29 merged and its row reads planned. PACA E2 stage 1 merged and its row reads pending. Two cut slices read pending. A person who asks "what is the status of the build" gets a different answer from each table.

That repo also holds no tracker database. The index build refuses to write, so the viewer cannot open. The person has no page to look at.

## Success metric

A person asks for the status of a portfolio and gets one count of every epic and slice, from the tracker and the merged pull requests, with the evidence named for each figure. We measure it on a fixture repo shaped like the AWAMS repo, with these checks.

- Each epic and each slice counts once, also when one member delivers an epic for another member.
- A State cell that disagrees with the tracker changes no count. It shows as one drift line.
- With no tracker database, `build_index.py` and the report still run, and every figure names its evidence.
- On the built viewer, the page `#/portfolio/<name>` and the board `#/board?portfolio=<name>` show the same state for each epic as the epic page.

## Announcement — the blog post before the feature

A portfolio file now groups the programs of one build. Ask for its status, and one report counts every epic and slice. It reads the tracker, the merged pull requests, and the branches that the integration branch already holds. It never reads a State cell as proof. A cell that disagrees shows as a drift line with its repair command. The viewer gains a portfolio page, and the Kanban board gains a portfolio scope, so you see every epic and slice of the build in five columns. A repo with no tracker database still opens, and each figure says where it came from.

## Screens

- `#/portfolio`: the list of portfolios in the index. No mockup file exists. It reuses the card and the list rows of the viewer.
- `#/portfolio/<name>`: one portfolio, with its outcome, its evidence line, its members, and the epic rows of each member. No mockup file exists. It reuses the panel and the table of the viewer.
- `#/board?portfolio=<name>`: the Kanban board scoped to one portfolio, in five columns. No mockup file exists. It reuses the board of ADR-0050.

Gate 2b records each screen in `interaction-design.md` and `ui-spec.jsonc`, from `contracts.md` and the existing components. No new visual style exists in this design.
