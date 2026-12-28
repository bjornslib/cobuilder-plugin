# Rubric: Slice 1 — Each team lead and item names its owner

Feature: chief-orchestrator
Epic: chief-orchestrator/C1
Slice goal: Each team lead row and item on the page says `chief`, also from an old store.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Records of two orchestrators never share a team lead [CRITICAL]
**Must be true:** Two conversations that start one task with one name get two team leads, or two held starts. No tool argument sets an owner.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- start_team_lead_tool`.
- Run one start from two conversation ids, then repeat it from one. Count the team leads and the start records.
- Do the same for a start that waits on a grant item. Allow one item, and check that one team lead starts.
- Pass an extra `orchestratorId` argument to the start tool. Check the stored owner.
**Scoring:**
- 1.0 — two starts for two conversations, one for a repeat, held starts stay apart, and the argument has no effect
- 0.5 — live starts stay apart, but held starts or the extra argument are not tested
- 0.0 — a conversation gets the team lead or the held start of another one, or a model can set the owner

### C2 — An old store reads as the chief and still works [CRITICAL]
**Must be true:** Records that were saved with no owner read as owned by the chief. Their press, adoption, and wake still work.
**Evidence to check:**
- Run the tests of `orchestrator_registry/orchestrator_records.test.ts`.
- Seed a store with a team lead record, an open item, a held post, a held steer, and a wake entry with no owner. Open the host.
- Press the old item, and read the state of the page.
**Scoring:**
- 1.0 — each old record reads as the chief, the press works, and nothing is lost or sent twice
- 0.5 — the owner reads right, but the press or the wake on an old record is not tested
- 0.0 — the host fails to open, or an old record is lost or has no owner

### C3 — Each new record holds its owner
**Must be true:** A new team lead record, start record, attention item, held start, held post, held steer, and wake entry hold `orchestratorId`.
**Evidence to check:**
- Run the durable host tests, then read one stored record of each of the seven types in a test store.
- Make each record from a conversation that is not the chief, and compare the stored id.
**Scoring:**
- 1.0 — all seven types hold the id of the calling conversation
- 0.5 — one or two types lack it
- 0.0 — three or more types lack it, or each one stores the chief

### C4 — The page says `chief` on each team lead row and item
**Must be true:** Each team lead row and each item on the page names its owner, also from an old store.
**Evidence to check:**
- Serve the real web page from a fake host that holds an old store and one new team lead.
- Browser check with the ChromeDevTools MCP tools: take a snapshot, and read the console messages.
- Read `GET /api/state` with the page token, and find the owner of each team lead and item.
**Scoring:**
- 1.0 — each row and item says `chief`, old and new, with no console error
- 0.5 — only the new records or only the rows show the owner
- 0.0 — the page shows no owner

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `orchestrator_registry/`, `goal_delivery/`, `attention_notification/`, `orchestrator_board/held_post.ts`, `waiting_lead/held_steer.ts`, `stop_delivery/team_lead_route.ts`, `engineer_channels/web_page_state.ts`, `engineer_channels/web_page/`. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- A second orchestrator, the start card, and the orchestrator record (slice 2)
- Team lead tools that are scoped to an owner (slice 3)
- The orchestrator list and the inbox (slices 11 and 12)
