# CLAUDE.md: priority-dev

## The Lightning studio

The live runs of the priority-dev-vision spikes use one Lightning studio.

| Item | Value |
|---|---|
| Teamspace | `language-model` |
| Studio | `agencheck-voice` |
| SSH | `ssh lightning` (the host alias in `~/.ssh/config`) |
| CLI | `lightning` (at `~/.local/bin/lightning`) |

The engineer approves that an agent starts and stops this studio. The
approval covers this studio only.

```
lightning studio status agencheck-voice --teamspace language-model
LIGHTNING_TEAMSPACE=language-model lightning studio start agencheck-voice
LIGHTNING_TEAMSPACE=language-model lightning studio stop agencheck-voice
```

`start` and `stop` take no `--teamspace` flag, so they read the teamspace from
`LIGHTNING_TEAMSPACE`.

When `ssh lightning` says that the studio is not running, start it with the
command above, then connect again. Stop the studio when the live runs end.

### After each start

A studio start can leave the two Pi installs without `node_modules`. Then no
team lead starts. Install them again, and check the version:

```
ssh lightning '. ~/.nvm/nvm.sh && cd ~/priority-dev-vision/pi-cli && npm ci --no-audit --no-fund'
ssh lightning '. ~/.nvm/nvm.sh && cd ~/priority-dev-vision/team-lead-agent/npm && npm ci --omit=peer --legacy-peer-deps --no-audit --no-fund'
ssh lightning '. ~/.nvm/nvm.sh && ~/priority-dev-vision/pi-cli/node_modules/.bin/pi --version'
```

Start a host only after the last command prints a version.

### Keys

The model keys live only in `~/priority-dev-vision/.env` on the studio, with
mode 600. Never print a key, and never copy a key into a record, a log, or a
commit.
