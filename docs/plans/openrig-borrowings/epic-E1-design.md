# Epic Technical Solution Design: E1, named grants

Feature: openrig-borrowings
Epic ID: openrig-borrowings/E1

## Scope and Intent

A new team lead gets only what the message that started the turn names. A repo of
the map `repo_access` counts as named when that message holds its link or its
`owner/name` (slice 34, ADR-0066). Each other case waits for a press of the
engineer. A forwarded or bot message is never his
input. The command line of the host grants its own start only. For a new
co-orchestrator, a confirmed start card or a rule of the Rules file is the
starting message (`chief-orchestrator`).

This branch holds the grant fix, in the commits `a4ad56a6`, `cbb49d6f`, and
`b26f0c3a`. A turn that a stop or a post starts gets nothing. A turn that he starts
can still use each name that he typed before. A reading of the code found these
faults.

| Fault | Where |
|---|---|
| A name from any earlier message of his is usable in a turn that he starts | `engineer_grant.ts`, the sets `secrets` and `repos` |
| A Board notice enters a run as a user entry, not as a run input. The turn still counts as his | `@howaboua/pi-durable-board`, `receiveBoardNotices` |
| A tool result in his turn can lead to a start with an earlier name. So can a retry when he types "thanks" | same |
| A forwarded or bot message is placed as his input. Its `secret:` and `repo:` words are inert, but the turn counts as his | `telegram_gateway.ts`, `admit` |

Board E8 adds `raise_blocker`. A blocker is one more Board post that a model wrote,
so it gives nothing.

The strict rule also refuses these cases. The press makes them usable.

- A name that he typed before the turn, also before the upgrade.
- A name that he gave only with `--team-lead-task`.

A second team lead that starts after the first one stops is refused today, because
a stop starts that turn. `scenarios/peer-thread.json` asks for such a start. This
is a reading of the code, and no scenario ran after the grant fix.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `secret_sharing/engineer_grant.ts` and test | Names of the starting message only | 6 |
| `host_config/config_file.ts` (new), `package.json` (`yaml`) | Read `version` and `repo_access`, closed schema | 34 |
| `repo_workspace/repo_goal.ts` | Read a repo from a link, and find a mapped repo in a text | 34 |
| `secret_sharing/engineer_grant.ts` | A mapped repo that the starting message names is given, with its secrets | 34 |
| `goal_delivery/start_team_lead_tool.ts` | The parameter `repo`, and the access in the result | 34 |
| `team_lead_oversight/oversight_host.ts`, `engineer_channels/web_page_host.ts` | `--config`, and read the file at each start | 34 |
| `stop_delivery/rpc_team_lead_route.ts` | The mapped secrets, and one host line with the variable names | 34 |
| `priority-dev/agents/orchestrator.md` | Pass the repo to the tool | 34 |
| `engineer_channels/telegram_channel.ts`, `telegram_gateway.ts` and tests | No engineer entry for a forwarded or bot message | 6 |
| `team_lead_oversight/oversight_host.ts` | The new check, then the held start | 6, 7 |
| `priority-dev/agents/orchestrator.md` (board slice 27) | Do not retry a start that waits | 7 |
| `goal_delivery/held_start.ts` (new), `start_team_lead_tool.ts` | Held start. A stored start is read before a start | 7 |
| `attention_notification/attention_item.ts` | Kind `grant` | 7 |
| `engineer_channels/engineer_press.ts`, `web_page_state.ts`, `engineer_channels/web_page/digest_pane.js`, `page_style.css` | Grant item and its press | 7 |
| `telegram_delivery/telegram_outbox.ts`, `telegram_job_chat.ts` | The grant item text with its code, and its chat. Not named as a Board post | 7 |
| `engineer_channels/telegram_channel.ts`, `telegram_gateway.ts` | `/allow <code>` presses a grant item | 7 |
| `scenario_run/`, `priority-dev/scenarios/peer-thread.json` | A scenario may press Allow | 7 |

## Types & Signatures

```ts
// secret_sharing/engineer_grant.ts
export type EngineerGrant = { typed: boolean; secrets: string[]; repos: Set<string>; named: Set<string> };
export function engineerGrant(harness, conversationId, context): Promise<EngineerGrant>;
export type Missing = { secrets: string[]; repo: RepoRef | null };
export function missingGrant(task: string, grant: EngineerGrant): Missing | null; // replaces checkTaskGrant

// engineer_channels/telegram_channel.ts
export type TelegramMessage = { content: string; requestId: string; typed: boolean };

// goal_delivery/held_start.ts
export type HeldStart = {
  actionHash: string; task: string; name: string; secrets: string[]; repo: RepoRef | null;
  state: "held" | "starting" | "started" | "denied"; childId?: string;
};
export function holdStart(harness: Harness, start: Omit<HeldStart, "state">): Promise<HeldStart>;
export function pressHeldStart(host: OversightHost, actionHash: string, decision: PressDecision): Promise<PressOutcome>;
```

**Repo access (slice 34, ADR-0066).**

```ts
// host_config/config_file.ts
export type HostConfig = { version: 1; repoAccess: ReadonlyMap<string, string[]> }; // key: owner/name in lower case
export function parseConfig(text: string): HostConfig; // throws and names the unknown field or the bad value
export function readConfig(file: string): { config: HostConfig; error?: string }; // no file: empty, no error

// repo_workspace/repo_goal.ts
export function repoFromLink(text: string): RepoRef | undefined; // owner/name, an https or ssh GitHub link, with or without a scheme, `www.`, `.git`, or a deeper path

// goal_delivery/start_team_lead_tool.ts
start_team_lead({ task: string, name?: string, repo?: string })
```

The file is `--config <file>`, and by default `priority.yaml` in the folder of the
store. A file that `--config` names and that does not exist stops the start of the
host. The host reads the file at each start of a team lead. A bad file gives no
entry, and each result that needs one says the cause. The host refuses a path
inside the jobs folder or the repos folder.

With `repo`, the host adds `repo:owner/name` to the task, so one path serves both
forms. A task that names another repo is refused, and so is a `repo` that is no
GitHub repo. A mapped name in a message is a whole `owner/name`, alone or inside a
GitHub link. `owner/name-two` is not `owner/name`. The secrets of a mapped repo go
to each team lead of that repo in that turn. The team lead gets one host line with
the variable names, and the start result holds `access:` with the repo and the
names. A refusal names the repo and the two ways: name it in your message, or add
it to the file.

**The rule.** `secrets` and `repos` come from the inputs that started the running
turn. Each input of that turn must be an engineer entry. Else both are empty.
`secrets` replaces the field `turn` of today. `named` holds every name of every
engineer entry. Only the grant item reads it.

**Added names.** As today, the host gives each team lead of that turn the names of
the starting message.

**The held start.** A start that lacks a grant opens one item of kind `grant`. The
key is a hash of the task, the name, the secret names, and the repo. A repeat
opens no second item. The host checks first that the vault holds each name. Slice
18 adds the repo list check before it.

**A name that he never typed.** A press can give it, when the vault holds it. The
item then says "you never named it".

**The item.** It has no team lead. So `pressItem` and the Telegram text branch on
the kind, before the branch for a held Board post. It shows the whole task as
quoted, redacted data. It lists each secret name and the repo. Each name says "you
named it before" or "you never named it".

**The press.** Allow starts that team lead with exactly those names. Deny starts
nothing. Answer sends your words with the item text made inert.

**Press on Telegram.** The Telegram message of a
grant item holds the task, the names, and a code: `<number>-<first 8 characters of
the action hash>`. Code reads `/allow <code>` before it admits an input. Only a
typed message of an allowed sender presses. A forwarded or bot message presses
nothing. The code of a closed item does nothing, and the reply says so. There is
no `/deny`, and no other item kind has a Telegram press.

**The chat of a grant item.** It names no team lead, so `telegramChatFor` gives
it no chat today. It goes to the chat of the Telegram message that started the
turn. If there is none, it goes to the all-jobs chat. With neither, only the
page holds it.

**Once only.** A press moves the state from `held` to `starting` in one commit.
The start runs after it. A host that opens and finds `starting` closes the item
and tells the orchestrator once to check the team leads. It does not start again.

**A failed start.** A start that fails leaves no process and writes no start
document. The state goes back to `held`, and the item stays open. The page, or the
Telegram reply, says why. Only a new press tries again.

**Stored start.** The press writes the `priority.team_lead_start` document of the
task and name. `start_team_lead` reads that document before it starts.

## Slice Decomposition

1. **Slice 6** builds the strict rule on the grant fix. A missing name gives a
   stated refusal.
2. **Slice 34** adds the repo map. It needs slice 6.
3. **Slice 7** turns the refusal into the grant item and its press. It needs board
   slice 27.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 6 | `secret_sharing/engineer_grant.test.ts`, `engineer_channels/telegram_gateway.test.ts` | Each of the four faults on the real board path and the real gateways. A blocker grants nothing. A name in the starting message passes |
| 7 | `goal_delivery/held_start.test.ts`, `engineer_channels/grant_press.test.ts`, `telegram_gateway.test.ts`, `engineer_channels/web_page/digest_pane.test.ts` | One start for a page press and a `/allow`. No start on Deny, on a forwarded `/allow`, or on a wrong code. A host kill during a start starts nothing twice. The task shows as text |
| 34 | `host_config/config_file.test.ts`, `repo_workspace/repo_goal.test.ts`, `secret_sharing/engineer_grant.test.ts`, `goal_delivery/start_team_lead_repo.test.ts` | Closed schema and bad file. Each link form. A link or `owner/name` gives the repo and its secrets. No mention, a longer name, a stop turn, and a forwarded message give nothing |

One live run proves slice 34: a goal with a link only pushes to a private repo,
and the team lead reads a mapped secret. Its record is
`docs/plans/openrig-borrowings/live/slice-34-record.md`.

One blind pass scores the changed prompt of slice 7, with its transcript. The
prompt test of board E8 must still pass.

One live run proves slice 7 with a real model and real team leads. `peer-thread.json`
passes with one press, and `/allow` on real Telegram starts one team lead. Its
record is `docs/plans/openrig-borrowings/live/slice-7-record.md`.

## Risks & Open Questions

- A planted text in his turn can still shape the task of a team lead that gets the
  named secret. The rule limits the names, not the task.
- One message can name a secret for one job, and the orchestrator can start two
  team leads with it in that turn.
- He cannot see that a web message holds pasted text of another writer.
- A second message that he sends while the orchestrator works gives nothing.
- A studio stop can lose the last writes. A grant item can then be open again, and
  he presses again. The team lead of the first press ended with the stop.
- A team lead that asks for a secret through `raise_blocker` cannot get it in that
  run. Secrets are fixed at the start.
- The engineer accepted that a misled orchestrator can reply to a team lead that
  holds a secret, with no press, while the answer switch is on.
- Each message that names a mapped repo gives it, also one that says to leave it
  alone. The token still reaches each repo that it allows.
