# Handover: `ensemble-shapes` and `chief-orchestrator`

Written on 2026-12-31 for the colleague who builds both programs.

**Goal of the engineer:** a chief that decides how many ensembles a goal needs, and orchestrators that decide the shape of their ensemble. The two programs take turns.

## Start here

1. `git fetch`, then use a worktree on the branch `design/openrig-borrowings`. All work is on it. Open no pull request and merge nothing without asking the engineer.
2. Read `01-product.md` and `04-slices.md` in this folder, then ADR-0067.
3. Read `docs/plans/chief-orchestrator/04-slices.md`. Its section "Turns with `ensemble-shapes`" has the same order from the other side.
4. Read `docs/plans/openrig-borrowings/HANDOVER-2026-12-30.md`. Use it for the test method and the merge choices only. Its table of slices is old: see "State of `openrig-borrowings`" below.
5. Read `priority-dev/CLAUDE.md` and `priority-dev/hosts/durable/CLAUDE.md` before you change code.

## Order

| Step | Program | Epics | Slices |
|---|---|---|---|
| 0 | `openrig-borrowings` | The open slice that step 2 needs | 7 |
| 1 | `ensemble-shapes` | S1 to S4 | 1 to 14 |
| 2 | `chief-orchestrator` | C1 to C3 | 1 to 9, 11 to 14 |
| 3 | `ensemble-shapes` | S5, S6 | 15 to 21 |
| 4 | `chief-orchestrator` | C4 to C7 | 15 to 19, 22 to 27 |

- `chief-orchestrator` slices 20 and 21 are slices 5 and 6 here. Skip them there.
- The table "Needs from other programs" in `04-slices.md` lists each dependency. The slices of `openrig-borrowings` in that table are closed, except 7.

## What the engineer decided

- He sees a shape and can change it afterwards. A shape is never an approval stage.
- Inside his goal, the chief starts and stops ensembles with no card. It uses approved repos and secrets only, stays in the budget, and tells him.
- One repo approval counts for each team lead of the goal. Each secret needs its own approval.
- The host saves and pushes. A team lead merges, and the orchestrator or the chief names it.
- The budget is for a goal, not for a day.
- Sharing a work folder is a choice of the orchestrator, and not the default.

## State of `openrig-borrowings`

`docs/plans/openrig-borrowings/00-status.md` is the newest record: 33 of 35 slices are closed. This is left:

1. **Slice 7.** The engineer sends `/allow` on real Telegram. Then a validator scores it.
2. **Slice 16.** `live/slice-16-record.md` exists, and the slice has no score.
3. **The last proof.** Run the whole suite, then the live end-to-end test of the program on the studio. Then audit each deliverable against current evidence.

Slices 27 (0.88) and 32 (0.83) are under the limit of 0.90. The engineer accepted both on 2026-12-31, because they did well on the critical criteria of their rubrics. Do not score them again.

**The tracker on the engineer's Mac is behind that file.** It still shows most of the closed slices as open. Sync the tracker and compare it first. Do not run `regenerate-status-files` before they agree, because it would write the old state over the file.

## State of the code

Epic S1 is built and pushed, and it is not deployed. The other epics have no code.

| Slice | Commit | Main files, under `priority-dev/hosts/durable/` |
|---|---|---|
| 1 | `f8752d49` | `coding_harness/pi/pi_session.ts` (`providerFailure`), `stop_delivery/deliver_stop.ts`, `team_lead_registry/team_lead_status.ts` |
| 2 | `73d7d630` | `provider_recovery/`, `team_lead_oversight/oversight_host.ts`, `stop_delivery/rpc_team_lead_route.ts` |
| 3 | `73d7d630` | `host_config/config_file.ts`, `host_config/config_source.ts`, `engineer_channels/web_settings.ts`, `engineer_channels/web_page/settings_pane.js` |

`d4a4801c` came just before. A team lead can now use each provider key that `.env` holds. That commit is on the studio.

**S1 was built with no rubric and no validator.** Write the rubrics and score slices 1 to 3 before you build on them. Look at these points:

- The kinds of failure come from the text of the provider. Only the NVIDIA text `429 {"status":429,"title":"Too Many Requests"}` was seen live. The other texts are guesses.
- While the host recovers, the orchestrator gets a note and no turn. No live run proved that.
- `agents/orchestrator.md` has one new rule for a failed provider. No blind run scored it.
- Only team leads have fallbacks. The orchestrator, the sub agents, the inspector, and the stop reader have none.
- A fallback can be a paid model, and no budget stops it before slice 6.
- The item "cannot go on" closes when the engineer answers it. It does not close by itself when the team lead works again.

## Tests

- The new tests are `provider_recovery/*.test.ts` and `stop_delivery/provider_failure.test.ts`. They pass.
- A wide run on the Mac before the Settings field had 1574 passed and 13 failed. Twelve need `bwrap`, which only Linux has. The files of the Settings field passed after that.
- The other failure is in `oversight_host_done_check.test.ts`, "two Check: lines". It passes its 5 second limit on this Mac, also at `d4a4801c`, before S1.
- The whole suite did not run after S1. Run it on the studio before you score S1.
- Run many files with `--no-file-parallelism`. Under load, tests pass their 5 second limit and look broken.
- Two tests of `tests/test_ddd_vocabulary.py` fail on the glossary entry "Draft", which is longer than two sentences. This work did not touch that file.

## What you write first

The gates are not recorded. Only the product plan and the slice table exist for `ensemble-shapes`.

1. The architecture, the program design, an epic design for each of S1 to S4, and the rubrics.
2. For S2, start from `docs/plans/chief-orchestrator/epic-C6-design.md`. It holds the design of the spend and the stop.
3. Get the approval of the engineer for them before you write code for S2 to S4.
4. Put the program into the tracker with `shared/tracker.py`, and record each gate there. Never edit a `00-status.md` by hand.
5. The gates of `chief-orchestrator` still wait for the engineer too. Ask for them before step 2.

## Blocked on the engineer

- **OpenRouter credit.** It used $225.14 of $225 on 2026-12-31, and he adds credit later. The key also has its own limit of $50, with $17.80 left. Slice 4 and each live run on a paid model need it.
- **`/allow` on Telegram** for `openrig-borrowings` slice 7. Only he can send it.
- **Keys and access.** Ask him for access to the studio. No key or token is in this repo, and none may go into it.

## The studio

- The studio is `agencheck-voice`. It stops itself when it is idle. Deploy with `priority-dev/tools/machines/lightning_studio/deploy.sh`.
- Its host runs `d4a4801c`, with free NVIDIA models in `state/priority.yaml`. They reach their rate limit often.
- Ask the engineer before you deploy or restart: he uses this host. `priority-local` on port 62600 is also his.
- One stopped team lead, `team-lead-e6db28c3`, is still there. It installed a wrong npm package named `pi` and changed the npm prefix. Do not go on with it.

## Rules that are easy to break

- A launch description gives no secret and no repo.
- The host never merges, and it never pushes to the main branch.
- Copy no code of ekip. It is Apache-2.0, and `priority-dev` is MIT. We take the ideas only.
- The engineer wants to approve a plan before anyone builds it.
