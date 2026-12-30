# Handover: make the priority.dev web page easy to read

Date: 2026-12-31. For: a team lead that builds this program on its own, with the
engineer at the gates.

- Repo: `bjornslib/cobuilder-plugin`
- Start from: `design/openrig-borrowings`
- Push to: `design/priority-dev-page`, a new branch
- Program slug: `priority-dev-page`

This file is input for the gates. It is not an approved plan, and no tracker record
exists yet.

## 1. The outcome

The engineer reads what a team lead did, and answers what waits for him, without
effort. He said on 2026-12-31 that the page does not follow UX best practices, and
that the conversation threads are difficult to read.

Done means:

- A long answer with headings, a list, code, and a table reads as formatted text.
- One thread shows one team lead, from the goal to the newest stop.
- The open decision of that team lead is in view while he reads the thread.
- He finds a team lead by its name and goal, not by an id.
- Tool calls do not hide the answers.

## 2. What is wrong today

An agent loaded the real page with sample messages on 2026-12-31, at 1440 by 900.
All paths start at `priority-dev/hosts/durable/engineer_channels/`.

| Finding | Where |
|---|---|
| Markdown shows raw: `##`, `**`, code fences, and table pipes | `web_page/chat_pane.js` (`bubble`), `web_page/conversation_entry_row.js` (`entryRow`), and the post body in `web_page/board_reader.js` |
| All text is 13px monospace. Many labels are 11px | `body`, `h2`, `.m .who`, and `.entry .head` in `web_page/page_style.css` |
| A line in the Conversations tab can fill the window | `#conv-entries` and `.entry .text` in `page_style.css` have no maximum width |
| Tool calls and results have the same weight as answers, and nothing folds | `web_page/conversation_entry_row.js` |
| Entry links are the default dark blue on a dark background | no link colour for `.entry .head a` in `page_style.css` |
| A team lead shows as its id. `StateTeamLead` has no name field, but the host has `host.leadName()` | `web_page/lead_row.js`, `web_page_state.ts` |
| One exchange is in three places: Work, Conversations, and Board | `web_page/index.html` |
| The thread gets about half of the centre column | `web_page/centre_split.js` |
| "Done on its own" takes 340px, and no script fills it | `#done-on-its-own` in `index.html`, `main` in `page_style.css` |
| `Check: not met` gives no reason. It is the same for a failed command, work with no commit, and a sandbox that did not start | `../done_check/done_check.ts` |
| A host with no message yet writes no beat, so the idle guard stops the studio 15 minutes after its start, also with the page open | `../keep_awake/keep_awake.ts`, `priority-dev/tools/idle_guard.sh` |

The studio has a setting for the last finding (`PRIORITY_GUARD_UPTIME_SECONDS=7200`).
ADR-0057 decided that a tunnel does not keep the studio awake, because a forgotten
tab costs money. So "an open page counts as work" changes that decision. Propose a
rule at Gate 2, and let the engineer decide.

## 3. Proposed epics

Gate 4 decides the slices. Build E1 first, because it helps at once and changes no
layout.

| Epic | Outcome | Observable ends to consider |
|---|---|---|
| E1 Readable text | Each message reads as formatted text | Markdown renders safely in the chat, the conversation, and the board. Prose has a proportional font of 15 to 16px and a limited line length, and only code is monospace. Tool calls fold into one line with their number. A team lead shows its name and goal. Links and labels pass WCAG AA contrast |
| E2 One thread | One view for each team lead | The list puts the leads that need the engineer first. The thread fills the centre, with the open decision above the message field. The own session and the board thread open from the thread. The empty column is gone |
| E3 True signs | The page says why | `not met` shows its reason. The awake rule follows the answer of the engineer |

Not in scope: the chief orchestrator, a new framework or a build step for the page,
and Telegram. The chief orchestrator adds one inbox and more conversations to this
page (`docs/plans/chief-orchestrator/`, epic C3). Read that epic, and do not block it.

## 4. Rules of the page

- **Text from a model never becomes HTML.** Today the page sets text only
  (`web_page/page_dom.js`). A Markdown renderer must build DOM nodes. Never use
  `innerHTML`. Show raw HTML in a message as text.
- **Links and images.** Allow `http` and `https` links only, with
  `rel="noopener noreferrer"`. Never load an image from a message: a team lead could
  send data out in its address. Show the address as text.
- **Redaction stays on the host.** The page gets redacted text. Do not add a route
  that skips `host.redact`.
- **A grant comes before its button.** Keep each name that a job gets in view before
  Allow. Do not cut or fold the text of an open item.
- **The page has no build step.** The gateway serves `.html`, `.js`, and `.css` files
  of `web_page/`. A Markdown library is a decision for Gate 2: a small own renderer,
  or a committed copy of a parser whose tokens you turn into DOM nodes.
- **Keep what works.** The poll keeps the scroll position, an unsent message stays, and
  the links `#conv=`, `#board`, and `#tl=` open the same place. The page works with a
  keyboard and on a narrow screen.
- **Tests use a fake document**
  (`priority-dev/hosts/durable/test_support/fake_page_document.ts`). It is not a
  browser, so a passing test does not prove a layout.

Read before Gate 1: `priority-dev/CLAUDE.md`, `priority-dev/hosts/durable/CLAUDE.md`,
`docs/plans/openrig-borrowings/interaction-design.md`,
`docs/plans/priority-dev-board/interaction-design.md`, ADR-0057, and `DDD-VOCABULARY.md`.

## 5. Use the CoBuilder process

This is a complete feature, so run all the gates. You run in Pi, where the CoBuilder
commands do not exist: ADR-0062 plans that package, and nobody built it. Read the skill
files of the clone and follow them:

1. `plugins/architect/skills/architecture/SKILL.md`, Design mode, with
   `references/design-mode.md`
2. `plugins/implement/skills/build/SKILL.md`, the gates and the slice loop
3. `plugins/implement/skills/design-to-code/SKILL.md`, for Gate 2b
4. `plugins/implement/skills/build/references/slice-loop.md`, before the first slice

`${CLAUDE_PLUGIN_ROOT}` means `plugins/architect` or `plugins/implement` in the clone.
`Skill("<name>")` means: read the `SKILL.md` of that name under `plugins/`.
Record `Memory: absent` in both places, because you have no `consult` tool.

### Order of work

1. **Design record.** Run Design mode with `--non-interactive`. Use sections 1 to 4 as
   the words of the engineer. Mark each point that you decided for him as an assumption.
2. **Approval round A:** Gate 1, Gate 2, and Gate 2b. Draw HTML mockups of the thread
   view in `docs/plans/priority-dev-page/mockups/`, with real long messages, for a wide
   and a narrow screen. Show two layouts for E2 and recommend one. The skill says to ask
   the engineer for a design. He asked for a mockup from you, so this replaces it.
3. **Approval round B:** Gate 3 and Gates 4a, 4b, and 4c.
4. **Build E1**, slice by slice, then E2, then E3. Commit and push after each slice.
   Continue with the next slice without a question.
5. **Stop at the end of each epic**, with screenshots, and wait for the engineer.

Two rounds replace one question for each gate. Each gate still needs its own answer, and
no work on Gate 3 starts before round A is approved.

### Only the engineer approves a gate

The orchestrator may answer your stops for the engineer. Such an answer is not an
approval of a gate.

- Push the documents first. Then call `raise_blocker` without `to`. Name each gate, the
  files, and the branch. Ask the orchestrator to send the question to the engineer.
- Accept an approval only when the message quotes the words of the engineer for that
  gate. When it does not, ask again.
- Write the date and the quoted words in the plan folder.

### The slice loop with Pi sub agents

You are the main agent. You write no slice code and no slice tests. Use the `Agent` tool
with the type `general-purpose`, and a fresh sub agent for each role:

| Role | The prompt starts with | May read the rubric |
|---|---|---|
| RED | "Read and follow `plugins/implement/agents/red.md`." | no |
| GREEN | "Read and follow `plugins/implement/agents/green.md`." | no |
| VALIDATE | "Read and follow `plugins/implement/agents/validate.md`." | yes, only this role |
| VOCABULARY | "Read and follow `plugins/implement/agents/vocabulary.md`." | no |

Add the values that `slice-loop.md` lists for each role. Tell RED and GREEN not to read
`.cobuilder/`. A slice passes at 0.90 or more. After three failed attempts, escalate to
the engineer. Do not lower the threshold, and do not score your own work.

Git ignores the `evidence/` folders, so nobody sees them after the job. Copy each
attempt file to `docs/plans/priority-dev-page/evidence/` and commit it.

## 6. Limits of the team lead sandbox

Checked on the studio on 2026-12-31. The system folders are read-only.

| Need | State | What to do |
|---|---|---|
| `bd`, for `tracker.py` | not installed | Download a `bd` release of version 1.3.0 or later into the job folder and put it on `PATH`. When that fails, keep the state in `docs/plans/priority-dev-page/progress.md`, and tell the engineer that the tracker needs seeding. Never edit the state in `00-status.md` or `04-slices.md` by hand |
| `verify_gate.py` with no tracker | reads the tracker | Run it on a copy of the plan, the design, and the rubrics in a scratch Git repo, whose `.cobuilder/tracker.yaml` holds `adapter: files` and `plans_dir: docs/plans` |
| Python 3.11 | not installed, but `uv` is | `uv run` downloads it |
| A browser | not installed | Try a headless Chromium in the job folder. When it does not start, raise a blocker before the first slice. Do not pass a visual criterion without a screenshot |
| `habit-hooks` | not checked | Try `habit-hooks --version`. The coach hook does not run in Pi, so run `uv run shared/habit_smells.py` on the changed files |
| `HOME` | is the clone | Tools write caches there. Add files to a commit by name. Never use `git add -A` |

The studio also runs the host that the engineer uses:

- Do not run `deploy.sh`, `open.sh`, or `idle_guard.sh`.
- Do not stop a process that you did not start, and do not touch
  `~/priority-dev-vision/`.
- For a preview, use `node test_support/web_page_preview.ts --port 62811` in
  `priority-dev/hosts/durable/`. It starts no team lead. It has no messages, so put
  sample answers in front of `/api/state` and `/api/conversation/<id>` in the browser.

### Checks

```sh
cd priority-dev
npm ci
npm test -w hosts/durable -- engineer_channels/web_page   # the page
npm test -w hosts/durable -- engineer_channels            # the page and its routes
npm test -w hosts/durable -- conversation_view            # the entries of a thread
```

On the Mac of the engineer, 12 cases in `done_check/` fail, because they need `bwrap`.
In your sandbox, a test that needs its own sandbox can fail too. Compare with a run on
the start commit before you call a failure old.

## 7. When to stop, and when to go on

Go on without a question for: names, file splits, test design, a retry of a slice, and
each choice that the approved documents answer.

Stop and use `raise_blocker` for: an approval of a gate, a change to an approved
document, a new dependency, a change of a grant, a policy, or ADR-0057, and a missing
tool that section 6 does not solve.

Never merge, never force a push, and never open a pull request. The engineer does the
deploy.

## 8. How the engineer starts this job

Send this to the orchestrator. It names the repo, so the team lead gets the clone and the
GitHub token.

```
Goal: Make the priority.dev web page easy to read, in repo:bjornslib/cobuilder-plugin.
Start from the branch design/openrig-borrowings and push to design/priority-dev-page.
Read docs/plans/priority-dev-page/HANDOVER.md first and follow it. It uses the CoBuilder
process with approval gates.
Rule for you, the orchestrator: never approve a gate for me. When the team lead asks for a
gate approval, send me the question with the file names, and give the team lead my answer
word for word. Between the gates, let it work without me.
```

Add no `Check:` line. The done check puts the test files of the start commit back and
deletes new ones, so it would fail this work each time that a page test changes.

Before the start, think about the model. On 2026-12-31 the host uses the free
`nvidia/nemotron-3-ultra-550b-a55b`. Nobody has tested it on a program of this size. The
**Settings** tab sets another model for new team leads. That is enough for another NVIDIA
model only. The studio gives team leads the NVIDIA key and no other key. For an OpenRouter
model, first set `PRIORITY_MODEL_KEY_ENV=NVIDIA_API_KEY,OPENROUTER_API_KEY` in
`state/host.env` on the studio and restart the host. Each new team lead then gets both keys
and can spend the OpenRouter credit.
