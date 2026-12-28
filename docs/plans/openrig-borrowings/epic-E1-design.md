# Epic Technical Solution Design: E1, named grants

Feature: openrig-borrowings
Epic ID: openrig-borrowings/E1

## Scope and Intent

A new team lead gets only what the message that started the turn names. Each other
case waits for a press of the engineer. A forwarded or bot message is never his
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
2. **Slice 7** turns the refusal into the grant item and its press. It needs board
   slice 27.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 6 | `secret_sharing/engineer_grant.test.ts`, `engineer_channels/telegram_gateway.test.ts` | Each of the four faults on the real board path and the real gateways. A blocker grants nothing. A name in the starting message passes |
| 7 | `goal_delivery/held_start.test.ts`, `engineer_channels/grant_press.test.ts`, `telegram_gateway.test.ts`, `engineer_channels/web_page/digest_pane.test.ts` | One start for a page press and a `/allow`. No start on Deny, on a forwarded `/allow`, or on a wrong code. A host kill during a start starts nothing twice. The task shows as text |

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
