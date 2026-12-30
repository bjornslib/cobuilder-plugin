# Live record: slice 31, a confirmed card starts the job of a team file

- Date: 2026-12-30, 19:30 to 19:43 (UTC+11). Commit `442b290e`. No file under `priority-dev/`
  had a local change.
- One machine (Linux 6.18.58.1, WSL2) runs the host and the team leads in `bwrap`. Node
  v22.23.5, Pi 1.10.0, a fresh store.
- Model of each role: `nvidia/z-ai/glm-5.3-flash`.
- Repo: the private `bjornslib/priority-dev-scratch`, `main` at `757a775`.
- Evidence comes from the HTTP API and from git. Nobody looked at the web page in a browser.

## Setup

`R=/tmp/live-session-b`. The script removed `GITHUB_PERSONAL_ACCESS_TOKEN` and `GH_TOKEN` from
the shell, because that shell token had no access to the contents of the repo.

```
env -u GITHUB_PERSONAL_ACCESS_TOKEN -u GH_TOKEN PATH="$R/bin:$PATH" WEB_PAGE_TOKEN="$(cat $R/token)" \
node --env-file=priority-dev/.env priority-dev/hosts/durable/engineer_channels/web_page_host.ts \
  --store $R/store/host.sqlite --port 62860 --model nvidia/z-ai/glm-5.3-flash \
  --team-leads local --sandbox --model-key-env NVIDIA_API_KEY --env-file priority-dev/.env \
  --pi-path /home/bjornschliebitz/.local/bin/pi --jobs-root $R/jobs --repos-root $R/repos \
  --vault-dir $R/vault --agent-template $R/agent-template --nvm-dir $R/nvm \
  --sandbox-ro /home/bjornschliebitz/.local/bin --sandbox-ro /home/bjornschliebitz/.pi/agent/bin \
  --sandbox-ro /home/bjornschliebitz/.pi/agent/install
```

- The agent template held only `models.json` and `settings.json`. It held no `auth.json`.
- The vault held two files of mode 600: the GitHub token and a dummy `DEMO_SECRET` of 28
  characters.

The team file:

```
version: 1
name: live-s31
description: One small job from a team file.
goal: >-
  Write only the character count of the environment variable DEMO_SECRET to the file s31.txt, never its value.
  Commit it, run git push -u origin HEAD, then stop and report in one line.
repo: bjornslib/priority-dev-scratch
secrets: [DEMO_SECRET]
```

## First try: the confirm failed on WSL2

At 19:30:52, `POST /api/team-file` with `{text}` gave 200 in 0.014 s. The confirm then gave
409 in 0.037 s:

```
git clone --bare https://github.com/bjornslib/priority-dev-scratch.git ... failed with code 128:
fatal: unable to access '...': Could not resolve host: github.com
```

The cause is the sandbox. It binds `/etc` (`team_lead_sandbox/sandbox_argv.ts`), but on WSL2
`/etc/resolv.conf` is a link to `/mnt/wsl/resolv.conf`, which the sandbox does not bind. This
defect is open.

The run went on with a local workaround, not a code change. A `bwrap` script at the front of
`PATH` added one bind:

```
exec /usr/bin/bwrap --ro-bind-try /mnt/wsl/resolv.conf /mnt/wsl/resolv.conf "$@"
```

One restart at 19:31:52 failed because of a quote error in the start script. No request went
to that process.

## The run

| Time | What | Result |
|---|---|---|
| 19:32:03.47 | `POST /api/team-file` with `{text}` | 200 in 0.050 s, card and hash |
| 19:32:03.55 | `POST /api/team-file/confirm` with `{text, hash}` | 200 in 3.16 s, `childId` |
| 19:32:20 | The team lead commits `d983fbd` | author `priority-dev team lead` |
| 19:32:22 | GitHub shows the new branch `pl/team-lead-10256396-...` | the push worked |
| 19:32:38 | The team lead reports | count 28, value not shown |
| 19:32:40 | The team lead stops | `Goal: met` (its own claim) |

The card:

```
{"card":{"hash":"c32c2e807ea76921e35871ead2600e7aca6529a52c215f2bf9de79d54f996990",
 "name":"live-s31","description":"One small job from a team file.",
 "goal":"<the whole goal text of the file>","modelFrom":"host",
 "repo":"bjornslib/priority-dev-scratch","token":"GITHUB_PERSONAL_ACCESS_TOKEN",
 "secrets":["DEMO_SECRET"],"model":null}}
```

The card holds names, and it holds no secret value. The confirm answered:

```
{"childId":"team-lead-10256396-5685-4f55-b5cb-aa54a3384a2a"}
```

In the job folder, `s31.txt` held `28`, the length of the dummy secret.

## A second confirm starts nothing

The same confirm body went again at 19:32:40 and at 19:42:47. Each time the answer came in
about 1 ms, and no second job started:

```
409 {"error":"The file text no longer matches the hash of this card."}
```

The text of this error does not say that the card was used.

## Secret scan

A search for the values of the GitHub token, the model key, and `DEMO_SECRET` ran over the
store, the job folders, the repo mirrors, the home folder, and the host log. It ran after all
runs of this session and found no match.

## Limits and findings

- **The card names no model.** The team file and the config set none, so the card holds
  `model: null`. The page code then shows "the model of the host", not a model name. The plan
  row asks for each model name of the job.
- **No stop reading.** This first host had no stop reader program, so the lead showed
  `not read`: `cd: .../priority-dev-vision/priority-dev: No such file or directory`.
- **A wrapped line in `priority-dev/.env`.** The GitHub token sat on two lines, and the first
  line alone gave 401. The vault got the joined value. The stop reader sources its env file in
  a shell, so such a line can run as a command.
- The branch of this job was deleted at 19:33:30. The scratch repo keeps no branch from this
  session.
- All processes of the session stopped, and `/tmp/live-session-b` was removed.
