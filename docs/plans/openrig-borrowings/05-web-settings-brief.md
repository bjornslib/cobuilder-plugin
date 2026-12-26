# Brief: web settings (proposed epic E7)

No gate covers this brief. Nothing is built. The mockup is
`mockups/web-settings.html`.

## Request

The engineer wrote on 2026-12-26: "we ought to add to the web interface some
configuration parameters: What repos are assigned to the orchestrators. Which
model (name strings) the orchestrators, team leads and sub agents (new sessions)
use."

## Today

| Setting | How it is set now |
|---|---|
| Orchestrator model | `--model` of the web host. The default is `ollama/deepseek-v4-pro:0813` |
| Team lead model | `--pi-arg` of the web host, or the agent template |
| Sub agent model | Each sub agent uses the model of its parent, unless an agent file names one |
| Repos | None. A goal names a repo as `repo:owner/name` |

## Proposal

- A settings file beside the policy file. The host reads it again when it
  changes, as it does for the policy file.
- A Settings tab on the web page. `POST /api/settings` needs the page token.
- One line in a change log for each save.
- At save, the host asks Pi on the team lead machine to list the model. Pi lists a
  model only when its key exists. A check on 2026-12-26 showed this with Pi
  1.11.0.

| Setting | When a change applies |
|---|---|
| Orchestrator model | At the next host start |
| Team lead model | New team leads. The team lead state keeps it |
| Sub agent model | New team leads, through agent files in the new agent folder |
| Repos | At the next grant check |

A restored team lead keeps its saved model.

## Slices

| Slice | Ends with |
|---|---|
| Models for new sessions | You change the team lead model on the page, and the next team lead uses it. The orchestrator model applies at the next start |
| Repos for the orchestrator | The page lists, adds, and removes repos, and the host uses the list |
| Sub agent model | A new team lead starts its sub agents on the model that you set |

The first slice needs slice 3 of E1, which saves the model of a team lead.

## Cost and risk

- A sub agent model needs an agent file for each built-in sub agent type. The file
  replaces the built-in prompt, so we must copy that prompt and keep it current.
- A new orchestrator model has no measured answer score. The last score was 0.550
  against a bar of 0.60.
- A repo job gets your GitHub token. The reach of that token limits what a team
  lead can touch, not this list.
- A provider with no key cannot be picked. You add the key to `.env` on the
  machine and name it in `--model-key-env`. The page never shows or takes a key.
- A draft review later found that the sub agent model can only be a default, and
  that the repo list must only limit. ADR-0058 holds both.

## Open questions

1. Does a repo in this list count as a repo that you named? "Yes" lets the
   orchestrator use it in any task. "No" keeps the rule of E0, and the list only
   limits.
2. Do you plan more than one orchestrator? Today one host holds one orchestrator.
3. Must the inspector model (`--inspector-model`) be on the page too?
4. Must an orchestrator model change apply at once, not at the next start?
