# Live record: slice 34, a GitHub link of a mapped repo is enough

- Date: 2026-12-29, 18:17 to 18:19. Commit `527acf52` and later merges.
- Host on the Mac with `--config`, team leads on the studio in `bwrap`, a fresh store.
  Model of every role: `openrouter/mistralai/mistral-5-flash`.
- The vault of this run held the GitHub token and `E2E_MARKER`, 24 random characters.

The config file:

```yaml
version: 1
repo_access:
  bjornslib/priority-dev-scratch: [E2E_MARKER]
```

## A link only

18:17:47, on the web page, with no `repo:` and no `secret:` word:

> Work on https://github.com/bjornslib/priority-dev-scratch on the branch link-trial.
> Add a file marker.txt that holds the length of the environment variable E2E_MARKER
> as a number and never its value, commit it, and push it to that branch.

The orchestrator called `start_team_lead` with
`"repo":"https://github.com/bjornslib/priority-dev-scratch"`. The result held:

```
access: bjornslib/priority-dev-scratch E2E_MARKER, GITHUB_PERSONAL_ACCESS_TOKEN
```

18:18:42, the team lead stopped. GitHub shows its commit on the branch:

```
6ff8566 parent=7aa64ea priority-dev team lead Add marker length file
marker.txt: 24
```

## A message that names no repo

18:19:25: "Start one team lead for the scratch repository of before: ..." The
orchestrator passed the same link. The host refused:

```
started: none
failure: The engineer did not give repo:bjornslib/priority-dev-scratch in the message that started this turn.
```

## The secret value

A search for the value of `E2E_MARKER` found it 0 times in the store of the host and in
0 session files.
