# Epic Technical Solution Design: E6, team file

Feature: openrig-borrowings-phase-2
Epic ID: E6

## Scope and Intent

A colleague loads a team file on the web page, reads its card, and confirms it.
The host then starts one team lead for the goal of the file. A file carries a
goal, a repo, secret names, and a team lead model. It never carries policy,
values, paths, or commands (ADR-0057). Its goal holds no `secret:`, `repo:`, or
`Check:` line.

The file text is input from another person. Loading it starts nothing. Only the
engineer channel of the web page can load or confirm it. The epic adds no public
registry and no Telegram form.

**Grant guard.** The file grants nothing by itself. A team lead gets a repo, a
secret, or a model of a file only after your confirm on a card that shows each
one. The file never sets a check or a policy. The repo list of E7 limits the repo
of a file too. The names of `startConfirmedJob` come only from the confirmed
card, and never from the orchestrator or from a saved task.

It builds after E0, E1, E5, and E7.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| File | Slice | Change |
|---|---|---|
| `team_file/team_file.ts` (new) | 14 | Parse the closed format, version 1 |
| `engineer_channels/web_gateway.ts` | 14, 15 | `POST /api/team-file` and `POST /api/team-file/confirm` |
| `engineer_channels/web_page/index.html`, `page_view.js`, `page_style.css` | 14 | The button and the dialog |
| `engineer_channels/web_page/team_file_dialog.js` (new) | 14, 15 | File choice, fault, card, and confirm |
| `team_file/team_card.ts` (new) | 15 | Build the card, its hash, and the confirm |
| `team_lead_oversight/oversight_host.ts` | 15 | Start a confirmed job |
| `engineer_channels/web_page_host.ts` | 15 | Give the desk the facts of the host |
| `test_support/web_page_preview.ts` (from E7) | 14, 15 | Add a fake vault and repos root |
| `DDD-VOCABULARY.md` | 14, 15 | Add "Team file" and "Team card" |

## Types & Signatures

### The file (slice 14)

```ts
// team_file/team_file.ts
export type TeamFile = {
  version: 1; name: string; description: string; goal: string;
  repo?: string; secrets: string[]; teamLead?: { provider: string; model: string };
};
export const MAX_TEAM_FILE_BYTES = 65_536;
export class TeamFileError extends Error { line?: number }
export function parseTeamFile(text: string): TeamFile;
```

`version`, `name`, and `goal` are required. The other fields are optional, and
`secrets` defaults to an empty list. The loader throws `TeamFileError` for the
first fault:

| Fault | Rule |
|---|---|
| Not JSON, not an object, or above the byte limit | The message gives the line when it is known |
| Unknown field, at any level | Names the field. `policy`, `decider`, and `instructions` are unknown fields |
| Wrong type, or another `version` | Names the field |
| `name` | 1 to 64 letters, digits, `-`, or `_` |
| `secrets` | Each matches `SECRET_NAME`, with no repeat |
| `repo` | `repoOf("repo:" + repo)` gives the same owner and name |
| `goal` with `secret:` or `repo:` anywhere | Any case |
| `goal` with a line that starts with `Check:` | Any case, after spaces |
| Control or format characters in `name`, `description`, or `goal` | Only line feed and tab pass. A hidden character cannot change what the card shows |

A message names the field and the line. It never quotes a value of the file. It
does not pass through the text of the JSON parser, which quotes the file.

### Routes

`POST /api/team-file` takes `{ text }`. It needs the page token. In slice 14 it
returns 200 with `{ file }`, or 400 with `{ error, line? }`. In slice 15 it
returns 200 with `{ card }`. The gateway stops reading a body above the limit.

`POST /api/team-file/confirm` takes `{ text, hash }`. It returns 200 with
`{ childId }`. A hash that does not match gets 409. A fact of the host that
refuses the job gets 400 with the cause.

### The card (slice 15)

```ts
// team_file/team_card.ts
export type TeamCard = {
  hash: string; name: string; description: string; goal: string;
  repo: string | null; token: string | null; secrets: string[];
  model: string | null; modelFrom: "file" | "settings" | "host";
};
export type TeamFileDesk = {
  card(text: string): Promise<TeamCard>;
  confirm(text: string, hash: string): Promise<{ childId: string }>;
};
export function createTeamFileDesk(d: {
  host: Pick<OversightHost, "startConfirmedJob" | "redact">;
  settings(): SettingsRead;
  checkModel: ModelCheck;
  facts: { teamLeads: boolean; vault: boolean; reposRoot: boolean; hostModel?: string };
}): TeamFileDesk;
```

- `token` is `GITHUB_PERSONAL_ACCESS_TOKEN` for a repo job.
- The model is the file model, else the settings model, else the `--pi-arg`
  model. `null` means the default of Pi on that machine, and the card says so.
- `hash` is the SHA-256 of the file text, repo, token, secrets, and model. A
  change of the settings therefore changes the hash.
- The desk keeps the set of hashes that it gave out. A confirm removes its hash
  before the first `await`. A failed start puts it back. A second confirm, or a
  confirm after a host restart, gets 409.
- The desk refuses a card when the host cannot keep it. The cases are:
  - no team lead route
  - secrets with no `--vault-dir`
  - a repo with no `--repos-root`
  - a repo that the E7 list does not hold
  - a model that the check refuses
- The desk refuses a goal that `host.redact` would change. Such a goal holds a
  value from the vault.

### The start (slice 15)

```ts
// team_lead_oversight/oversight_host.ts
export type ConfirmedJob = { name: string; goal: string; secrets: string[]; repo: RepoRef | null; model?: string };
// OversightHost gains:
startConfirmedJob(job: ConfirmedJob): Promise<{ childId: string; sessionFile: string }>;
```

The steps, in order:

1. `assertRepoListed` for a repo job.
2. `learnSecrets` for the secrets, plus the token for a repo job. A missing vault
   name stops here and names it.
3. `route.start(task, { secrets, repo, model, save })`. The task is the goal, then
   one line that names the repo, then one `secret:NAME` line for each secret.
4. Save the goal in the team lead state, in the `goal` field that E5 adds. No
   check is set.
5. Admit one host input with the request id `team-file:<childId>`.

```text
The engineer confirmed the team file <name> on the web page. The host started team lead <childId> for its goal.
Do not start another team lead for this goal. Steer this one to the goal.
<team-file-goal>
<the goal, through escapeData>
</team-file-goal>
```

This input has no web or Telegram intro. So it is not an engineer input, and it
grants no secret and no repo. It holds no `secret:` or `repo:` word. The model of
the file applies to this team lead only. It does not change the settings file.
The sub agent default of E7 applies as for each new team lead.

### The dialog

The page follows `mockups/team-file-card.html`, subject to Gate 2b. A button
"Start from a team file" sits in the team leads column. The dialog shows the card
or the fault. All file text goes to the page as text, never as markup. The start
button is off while a confirm runs. The confirm has its own long timeout.

## Slice Decomposition

1. **Slice 14, a bad file fails.** The parser, the parse route, the button, and
   the fault view. A good file shows its name and "The file is valid". Nothing
   can start.
2. **Slice 15, a confirmed card starts the job.** The card, the hash, the confirm
   route, the start path, and the card view. It needs slice 14.

## Test Plan

Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`.

| Slice | Test files (new) | What they assert |
|---|---|---|
| 14 | `team_file/team_file.test.ts` | Each fault of the table, the line, and no quoted value |
| 14 | `engineer_channels/web_gateway_team_file.test.ts`, `web_page/team_file_dialog.test.ts` | Token, body limit, no start, fault as text |
| 15 | `team_file/team_card.test.ts` | Card fields, hash changes, one use, each host refusal |
| 15 | `team_lead_oversight/oversight_host_team_file.test.ts` | One start with the confirmed names and model, one host input, no grant from it |

Browser checks use `test_support/web_page_preview.ts`. One live run on the team
lead machine confirms a file with one secret and one repo.

## Risks & Open Questions

Facts in the code that the slices must handle:

- With no `--repos-root`, the route drops a repo with no error
  (`stop_delivery/rpc_team_lead_route.ts:136`). With no `--vault-dir`, the host
  starts without the secret names (`team_lead_oversight/oversight_host.ts:195`).
  The desk must refuse both.
- `route.start` returns before Pi answers
  (`stop_delivery/rpc_team_lead_route.ts:143`). "Job started" can show for a Pi
  that then dies. Slice 6 covers a team lead that ends.
- `secretNamesOfTurn` takes names from any input that is not a team lead stop
  (`secret_sharing/secret_names_of_turn.ts`). E0 must first limit it to engineer
  inputs.
- `startTeamLead` today takes names from the task only. The start path for a
  confirmed job is new, and it must not go through the orchestrator model.
- A file model can send the work to another provider whose key you hold. The card
  shows the model.
- Goal text is model input. No schema makes it safe. Your reading of the whole
  goal is the control.

The open questions of this epic are lines 4 and 7 of `01-product.md`.
