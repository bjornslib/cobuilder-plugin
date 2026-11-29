# Evaluation: the tidy step replay (E1, slice 10)

Date: 2026-11-29. Result files: `results/baseline/` and `results/rerun/`, commit 25cda46.

This record holds the replay with the tidy step on and off. It gives the setup, the results of each run, the comparison, what the tidy steps did, and the limits of the result.

## 1. Setup

| Fact | Value |
|---|---|
| Seed repo | A `shop` package with 20 files, at the folder limit of 20. A `payments` package holds the gateway, `percent_of`, and `mask_card`. The `shop` boundary record forbids `payments/**` |
| Slices | Six tasks: discount codes, tax by region, shipping by weight, invoice text, refund of a line, and card label. Each slice test imports from the `shop` package root |
| Follow-on tasks, baseline | Three tasks: stacked discount codes, a UK region, and free shipping from 10000 cents |
| Follow-on tasks, rerun | Six tasks. The first three are the baseline tasks. The last three are currency on every line, an audit trail, and known skus only |
| Builder | `claude -p`, Haiku, effort high, one session for each GREEN slice |
| GREEN role | The body of `plugins/implement/agents/green.md`, passed with `--append-system-prompt`. The `--agent` flag finds no plugin agent in print mode with this build. The `--plugin-dir` flag still loads the plugin skills |
| Tidy condition on | After a slice, GREEN runs once in tidy mode when the evidence packet has in-scope findings. No more than two tidy slices run in a row. A slice that would need a third tidy escalates, and no tidy runs |
| Tidy condition off | No tidy step runs |
| Follow-on sessions | A fresh session for each task, without the plugin, model Haiku. The harness writes the hidden test after the session ends |
| Runs | Baseline: one run for each condition. Rerun: two runs for each condition |
| Token measure | The sum of input, output, cache creation, and cache read tokens in the final stream-json result line |
| Confound | The runs sit inside the `cobuilder-plugin` repo. Claude Code loads `CLAUDE.md` from ancestor folders. The repo file therefore reached every session in both conditions. This includes the follow-on sessions |

The baseline runs came before slice 11. Slice 11 put the coach signals into the evidence packet. In the baseline, the packet held no in-scope finding in any on slice. No tidy step could start.

## 2. Results per run

| Run | Condition | Slices passed | Tidy slices | Tidy seconds | Tidy tokens | Escalated slices | Follow-ons passed | Follow-on seconds | Follow-on tokens |
|---|---|---|---|---|---|---|---|---|---|
| baseline on-1 | on | 6 of 6 | 0 | 0 | 0 | 0 | 3 of 3 | 170 | 2,463,731 |
| baseline off-1 | off | 6 of 6 | 0 | 0 | 0 | 0 | 3 of 3 | 170 | 2,316,215 |
| rerun on-1 | on | 6 of 6 | 4 | 206 | 2,483,425 | 2 | 6 of 6 | 371 | 5,113,259 |
| rerun on-2 | on | 6 of 6 | 4 | 196 | 1,990,308 | 2 | 6 of 6 | 386 | 4,654,850 |
| rerun off-1 | off | 6 of 6 | 0 | 0 | 0 | 0 | 6 of 6 | 423 | 5,472,486 |
| rerun off-2 | off | 6 of 6 | 0 | 0 | 0 | 0 | 6 of 6 | 410 | 5,131,214 |

The GREEN slices and the whole run cost the following amounts in the rerun.

| Run | GREEN slice seconds | GREEN slice tokens | Whole run seconds | Whole run tokens |
|---|---|---|---|---|
| rerun on-1 | 219 | 3,124,327 | 796 | 10,721,011 |
| rerun on-2 | 203 | 2,775,854 | 785 | 9,421,012 |
| rerun off-1 | 214 | 2,828,143 | 637 | 8,300,629 |
| rerun off-2 | 208 | 3,113,532 | 618 | 8,244,746 |

The whole run figure adds the GREEN slices, the tidy steps, and the follow-on tasks.

The final shape of the `shop` folder in each rerun:

| Run | Top-level `.py` files in `shop` | Sub-packages in `shop` |
|---|---|---|
| rerun on-1 | 23 | 3 (`billing`, `returns`, `pricing`) |
| rerun on-2 | 24 | 1 (`billing`) |
| rerun off-1 | 26 | 0 |
| rerun off-2 | 25 | 0 |

The baseline runs did not record the folder shape.

## 3. Comparison

The comparison uses the mean of the two rerun runs in each condition.

| Measure | On | Off | Difference |
|---|---|---|---|
| Follow-on resolve rate | 100% (12 of 12) | 100% (12 of 12) | none |
| Follow-on seconds | 378.5 | 416.5 | -9.1% |
| Follow-on tokens | 4,884,055 | 5,301,850 | -7.9% |
| GREEN slice seconds | 211 | 211 | 0% |
| GREEN slice tokens | 2,950,091 | 2,970,838 | -0.7% |
| Tidy seconds | 201 | 0 | +201 |
| Tidy tokens | 2,236,867 | 0 | +2,236,867 |
| Whole run seconds | 790.5 | 627.5 | +26.0% |
| Whole run tokens | 10,071,012 | 8,272,688 | +21.7% |
| Escalated slices | 2 | 0 | +2 |

The spread between two runs of the same condition is large. The follow-on tokens differ by 6.6% between the two off runs and by 9.8% between the two on runs. The two baseline runs differ by 6.4% in follow-on tokens, and neither had a tidy step. The 7.9% gap between the conditions is within this spread.

The tidy steps saved about 38 seconds and about 0.42 million tokens on the follow-on tasks. They cost about 201 seconds and about 2.24 million tokens per run. The whole run cost about 163 seconds and 1.80 million tokens more with the tidy steps on.

## 4. What the tidy steps did

- Each on run tidied after slices 1, 2, 4, and 5. Slices 3 and 6 reached the cap of two tidy slices in a row. The harness skipped the tidy step on those slices and recorded the slice as escalated.
- Every tidy run kept its tests passing. All eight tidy runs passed the seed tests.
- Each on run found one in-scope finding at every slice. Each finding was a `crowded-folder` finding on `shop`. The packet showed the same finding at every later slice, after each earlier tidy step.
- The tidy steps made sub-packages. Run on-1 moved code into `billing`, `returns`, and `pricing`. Run on-2 moved code into `billing`.
- The tidy steps did not bring the `shop` folder under the limit of 20. The on runs ended with 23 and 24 top-level files. The off runs ended with 26 and 25 top-level files and no sub-package.

## 5. Limits

- The follow-on resolve rate stayed at 100% in both conditions, in the baseline and in the rerun. The replay cannot show a gain in the resolve rate.
- The follow-on cost fell by about 8% with the tidy steps on. The spread between runs of one condition is as large. Two runs per condition are too few for a result.
- The tidy steps cost far more than they saved. Each on run paid about 201 seconds and 2.24 million tokens. The follow-ons saved about 38 seconds and 0.42 million tokens.
- The tidy steps did not clear the finding. The `crowded-folder` finding stayed at every slice. The harness does not check that a tidy step clears its finding.
- The cap fired in slices 3 and 6 of both on runs. Because the finding stayed, each chain of tidy slices reached the cap.
- The tidy steps passed the seed tests only. The replay did not run VALIDATE with the tidy rubric.
- The GREEN role came from `green.md` as an appended system prompt. The `--agent` form also applies the agent's `tools` and `model` fields. This replay applied its own tools list and the model flag only.
- The baseline runs had no in-scope findings, so they show only that no tidy step ran. They do not measure the tidy step.
- The follow-on tasks may be too easy. Every follow-on passed in every run. Haiku at effort high solved all six tasks in both conditions.
- The runs sit inside the repo. Claude Code loads the repo `CLAUDE.md` in every session, so the file reached the follow-on sessions as well.

## 6. What the next replay needs

- At least five runs for each condition. Five runs show the spread between runs.
- Follow-on tasks that a weaker model fails in some runs. The current six pass in every run.
- A VALIDATE pass with the tidy rubric after each tidy step. The replay then measures whether a tidy step keeps the test count and the assertion count.
- A check after each tidy step. The evidence packet runs again, and the replay records whether the finding key is gone.
- A location for the runs outside the repo, so that no ancestor `CLAUDE.md` reaches the sessions.
- A record of the folder shape for the baseline runs.
