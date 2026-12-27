# Epic Technical Solution Design: E0, named grants

Feature: openrig-borrowings
Epic ID: openrig-borrowings/E0

## Scope and Intent

A new team lead gets only what the message that started the turn names. Each other
case waits for a press of the engineer. A forwarded or bot message is never his
input. The command line of the host grants its own start only.

The built rule is in the commits `a4ad56a6`, `cbb49d6f`, and `b26f0c3a`. It does
not meet this rule. A reading of the code found these faults.

| Fault | Where |
|---|---|
| A name from any earlier message of his is usable in a turn that he starts | `engineer_grant.ts`, the sets `secrets` and `repos` |
| A Board notice enters a run as a user entry, not as a run input. The turn still counts as his | `@howaboua/pi-durable-board`, `receiveBoardNotices` |
| A tool result in his turn can lead to a start with an earlier name. So can a retry when he types "thanks" | same |
| A forwarded or bot message is placed as his input. Only its own words are made inert | `telegram_gateway.ts`, `admit` |

The strict rule also refuses these cases. The press makes them usable.

- A second team lead after the first one stops (`scenarios/peer-thread.json`).
- A name that he typed before the upgrade, because the old entry has no mark.
- A name that he gave only with `--team-lead-task`.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `secret_sharing/engineer_grant.ts` and test | Names of the starting message only | 1 |
| `engineer_channels/telegram_channel.ts`, `telegram_gateway.ts` and tests | No engineer entry for a forwarded or bot message | 1 |
| `team_lead_oversight/oversight_host.ts` | The new check, then the held start | 1, 2 |
| `orchestrator_judgement/goal_instructions.md`, or `agents/orchestrator.md` after board slice 27 | Do not retry a start that waits | 2 |
| `goal_delivery/held_start.ts` (new), `start_team_lead_tool.ts` | Held start. A stored start is read before a start | 2 |
| `attention_notification/attention_item.ts` | Kind `grant` | 2 |
| `engineer_channels/engineer_press.ts`, `web_page_state.ts`, `web_page/digest_pane.js`, `page_style.css` | Grant item and its press | 2 |
| `scenario_run/`, `priority-dev/scenarios/peer-thread.json` | A scenario may press Allow | 2 |
| `DDD-VOCABULARY.md` | `Grant`, `Grant item`, `Held start` | 1, 2 |

## Types & Signatures

```ts
// secret_sharing/engineer_grant.ts
export type EngineerGrant = { secrets: string[]; repos: Set<string>; named: Set<string> };
export function engineerGrant(harness, conversationId, context): Promise<EngineerGrant>;
export type Missing = { secrets: string[]; repo: RepoRef | null };
export function missingGrant(task: string, grant: EngineerGrant): Missing | null;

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

**The rule.** `secrets` and `repos` come from the first input of the running turn.
Each input of that turn must be an engineer entry. Else both are empty. `named`
holds every name of every engineer entry. Only the grant item reads it.

**Added names.** As today, the host gives each team lead of that turn the names of
the starting message.

**The held start.** A start that lacks a grant opens one item of kind `grant`. The
key is a hash of the task, the name, the secret names, and the repo. A repeat
opens no second item. The host checks first that the vault holds each name. It also
applies the repo list of slice 13 first.

**The item.** It shows the whole task as quoted, redacted data. It lists each
secret name and the repo. Each name says "you named it before" or "you never named
it".

**The press.** Allow starts that team lead with exactly those names. Deny starts
nothing. Answer sends your words with the item text made inert.

**Once only.** A press moves the state from `held` to `starting` in one commit.
The start runs after it. A host that opens and finds `starting` closes the item
and tells the orchestrator once to check the team leads. It does not start again.

**Stored start.** The press writes the `priority.team_lead_start` document of the
task and name. `start_team_lead` reads that document before it starts.

## Slice Decomposition

1. **Slice 1** brings the three commits to the board branch and builds the strict
   rule. A missing name gives a stated refusal. In the simulation on 2026-12-27,
   only `DDD-VOCABULARY.md` had a conflict. Board slices 27 to 38 can add more.
2. **Slice 2** turns the refusal into the grant item and its press.

The peer thread scenario fails between slice 1 and slice 2.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 1 | `secret_sharing/engineer_grant.test.ts`, `engineer_channels/telegram_gateway.test.ts` | Each of the four faults on the real board path and the real gateways. A name in the starting message passes |
| 2 | `goal_delivery/held_start.test.ts`, `engineer_channels/grant_press.test.ts`, `web_page/digest_pane.test.ts` | One start for two presses. No start on Deny. A host kill during a start starts nothing twice. The task shows as text |

Slice 1 is proved on the board branch: the whole workspace suite runs there. One
blind pass scores the changed instruction of slice 2, with its transcript.

## Risks & Open Questions

- A planted text in his turn can still shape the task of a team lead that gets the
  named secret. The rule limits the names, not the task.
- One message can name a secret for one job, and the orchestrator can start two
  team leads with it in that turn.
- He cannot see that a web message holds pasted text of another writer.
- A second message that he sends while the orchestrator works gives nothing.
- The question whether a press may give a name that he never typed is open. See
  question 4 in `01-product.md`.
