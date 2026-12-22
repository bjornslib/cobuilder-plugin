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

The studio keeps its disk, but the two Pi installs come back without
`node_modules`. The studio's `~/.lightning_studio/on_start.sh` runs
`~/priority-dev-vision/bin/studio_on_start.sh`, a copy of
`tools/studio_on_start.sh`, and that installs them again. It takes about a minute.
Start a host only after this prints a version:

```
ssh lightning '. ~/.nvm/nvm.sh && ~/priority-dev-vision/pi-cli/node_modules/.bin/pi --version'
```

The log of the start is in `~/.lightning_studio/logs/`. When you change
`tools/studio_on_start.sh`, copy it to the studio again:

```
ssh lightning 'cat > ~/priority-dev-vision/bin/studio_on_start.sh' < tools/studio_on_start.sh
```

### Keys

The model keys live only in `~/priority-dev-vision/.env` on the studio, with
mode 600. Never print a key, and never copy a key into a record, a log, or a
commit.
