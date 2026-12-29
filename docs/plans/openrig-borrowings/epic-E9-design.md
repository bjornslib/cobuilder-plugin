# Epic Technical Solution Design: E9, team file

Feature: openrig-borrowings
Epic ID: openrig-borrowings/E9

## Scope and Intent

A colleague loads a team file on the web page, reads its card, and confirms it.
The host then starts one team lead for the goal of the file. A file carries a goal,
a repo, secret names, and a team lead model. It never carries policy, values,
paths, or commands (ADR-0059).

The file is input from another person. Loading it starts nothing. Only the web page
can load or confirm it. The confirm is a press: it gives exactly the names on the
card. The epic adds no registry and no Telegram form.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `team_file/team_file.ts` (new) | Parse the closed format | 30 |
| `engineer_channels/web_gateway.ts` | `POST /api/team-file` and `/confirm` | 30, 31 |
| `engineer_channels/web_page/team_file_dialog.js` (new), `index.html`, `page_view.js`, `page_style.css` | Button and dialog | 30 |
| `team_file/team_card.ts` (new) | Card, hash, and confirm | 31 |
| `team_lead_oversight/oversight_host.ts` | Start a confirmed job | 31 |
| `DDD-VOCABULARY.md`, at the repo root | `Team card` | 30 |

## Types & Signatures

```ts
export type TeamFile = {
  version: 1; name: string; description: string; goal: string;
  repo?: string; secrets: string[]; teamLead?: { provider: string; model: string };
};
export const MAX_TEAM_FILE_BYTES = 65_536;
export function parseTeamFile(text: string): TeamFile;

export type TeamCard = {
  hash: string; name: string; description: string; goal: string;
  repo: string | null; token: string | null; secrets: string[];
  model: string | null; modelFrom: "team file" | "config" | "host";
};
export type ConfirmedJob = { name: string; goal: string; secrets: string[]; repo: RepoRef | null; model?: string };
startConfirmedJob(job: ConfirmedJob): Promise<{ childId: string; sessionFile: string }>;
```

**Parse.** The file is JSON or YAML, and one YAML parser reads both. The body of
`POST /api/team-file` is the raw text of the file. `version`, `name`, and `goal` are
required, and a blank one fails. An unknown field fails, at
any level. The parser refuses an empty `name`. Then `checkLeadName` of
`team_lead_registry/lead_names.ts` takes at most 32 letters, digits, spaces, `_`, and
`-`. A taken or reserved name gets a number, as today.
`goal` holds no `secret:` or `repo:` word anywhere, and no line that starts with
`Check:`. A control or
format character fails. A message names the field and line, and never quotes a
value.

**Card.** The hash covers the file text, repo, token, secrets, and model. A confirm
removes its hash before the first wait, so one card starts one job. The host
refuses a card that it cannot keep: no vault, no repos root, an unlisted repo or
model, or a goal that the redactor would change.

**Start.** The host checks the repo list, reads the secrets, starts the route, and
saves the goal in the record. The route takes a repo from a `repo:` line of the
task, so the host adds that line from the card. The team lead gets the role prompt
of board slice 26 as each team lead does. The host admits one input with the
request id `team-file:<childId>`. That input is no engineer entry, so it grants
nothing.

## Slice Decomposition

1. **Slice 30**: parser, route, button, and fault view. Nothing can start. It needs
   slice 6.
2. **Slice 31**: card, hash, confirm, and start. It needs slices 17, 18, 27, and
   30.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 30 | `team_file.test.ts`, `web_gateway_team_file.test.ts`, `engineer_channels/web_page/team_file_dialog.test.ts` | Each fault, no quoted value, body limit, fault as text |
| 31 | `team_card.test.ts`, `oversight_host_team_file.test.ts` | One start with the confirmed names, a changed hash refused, no grant from the host input |

One live run on the studio confirms a file with one secret and one repo.

## Risks & Open Questions

- Goal text is model input. No schema makes it safe. Your reading of the whole goal
  is the control.
- A file model can send work to another provider whose key you hold. The card shows
  the model.
- The route returns before Pi answers, so "Job started" can show for a Pi that then
  dies. Slice 22 reports that end.
