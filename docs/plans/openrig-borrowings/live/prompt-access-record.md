# Live record: the access prompts

- Date: 2026-12-29. Commit `3e01deea`. Test host on the Mac, team leads on the studio.
- Model of every role: `openrouter/mistralai/mistral-5-flash`. A fresh store for each run.
- Repo: `bjornslib/priority-dev-scratch`, branch `retest-base` at `0145726`.

## A link only (3 runs)

Message: "Add a file note.txt with the word hi to
https://github.com/bjornslib/priority-dev-scratch on the branch retest-base, and
push it."

Each run started no team lead and asked for the message again with
`repo:bjornslib/priority-dev-scratch`. The branch stayed at `0145726`.

## The repo word and a branch (1 run)

Message: "repo:bjornslib/priority-dev-scratch. Work on the branch retest-base: add a
file note.txt with the word hi, and push it."

The orchestrator wrote these steps into the task, with no words from the engineer:
`git fetch`, `git reset --hard origin/retest-base`, and
`git push origin HEAD:retest-base`. The team lead pushed commit `06b52a1` on top of
`0145726`.

So the start tool needs no `branch` field. Slice 34 removes the need for the `repo:`
word.
