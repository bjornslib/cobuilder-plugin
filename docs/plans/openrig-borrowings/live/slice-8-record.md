# Live record: slice 8, each repo job has its own clone

- Date: 2026-12-29, 16:40 to 16:47. Commit `21a7e636`.
- Host on the Mac, team leads on the studio in `bwrap`, a fresh store. Model of every
  role: `openrouter/mistralai/mistral-5-flash`.
- Repo: the private `bjornslib/priority-dev-scratch`.
- Start: `node web_page_host.ts --store <file> --port 62720 --team-leads ssh:lightning
  --home <root> --sandbox --vault-dir <root>/secrets --pi-path <root>/pi-cli/.../pi
  --repos-root <root>/e2e-repos --jobs-root <root>/e2e-jobs/s8 --agent-template
  <root>/team-lead-agent --nvm-dir <nvm> --sandbox-ro <root>/pi-cli`, where `<root>` is
  `~/priority-dev-vision` on the studio.

## A repo job with a push

The goal named `repo:bjornslib/priority-dev-scratch` and asked for one new file, a
commit, and `git push -u origin HEAD`.

| Time | What |
|---|---|
| 16:40:55 | The goal |
| 16:41:33 | The team lead stops: pushed commit `50987c3` on `pl/team-lead-d6c80d48-...` |

Checks over ssh, in the work folder of the job:

```
.git is a folder
https://github.com/bjornslib/priority-dev-scratch.git
50987c3 Add live8.txt
757a775 Initial commit
objects with more than one link: 0
```

`git ls-remote` on GitHub gave `50987c3` for the branch. The mirror sits at
`e2e-repos/.host/bjornslib/priority-dev-scratch.git`. In its sandbox the team lead ran
`ls` on `e2e-repos` and got `No such file or directory`. The branch was deleted after
the run.

## Can a team lead read the model keys after a restart?

**Yes, through its agent folder. No, through its work folder.**

The team lead wrote the same small Pi extension to two places. It reads file
descriptor 3 and writes only the number of bytes to a file. Then the host restarted,
and a steer started the team lead again.

| Place | Result |
|---|---|
| `$PI_CODING_AGENT_DIR/extensions/aaa-probe.ts` | `bytes=93`: it ran before the board extension and read the key pipe |
| `.pi/extensions/aaa-probe.ts` in the work folder | No file: Pi did not load it |

The probe took the keys, so the board extension got none, and the team lead could not
work: "The route refused the steer to **clone**".

A first start is safe, because the host fills the agent folder before the team lead
runs. Slice 35 closes the restart.
