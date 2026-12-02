# Pi and OMP score report

- result: abort gate 3 fires
- sessions: 7
- stops: 37
- pi sessions: 4
- omp sessions: 3
- score: 0.497
- baseline: 0.654
- difference: -0.157
- interval: [-0.285, -0.064]
- interval width: 0.221

The interval of the difference lies wholly below zero. The abort condition of the goal holds:

> On a labelled sample of Pi or OMP stops, D1 scores clearly below the Claude Code baseline of 0.654

| session | host | stops | score |
|---|---|---|---|
| 01a08eac | pi | 6 | 0.528 |
| 01a0dca3 | omp | 6 | 0.566 |
| 01a0dcaf | omp | 6 | 0.167 |
| 01a0e6ec | pi | 4 | 0.625 |
| 01a0e9f3 | pi | 4 | 0.625 |
| 01a16c58 | omp | 5 | 0.467 |
| 01a21252 | pi | 6 | 0.583 |

## Basis and decision

- The labels behind this score are model drafts (gpt-6.1-terra with the drafting guide). The engineer did not confirm them. The engineer's review found many drafts wrong and D1's readings qualitatively good; the corrections are kept locally (Git-ignored).
- Task model Mercury 3, judge Mercury 3 at reasoning effort high, as in the 0.654 run. The same program on gpt-6.1-terra scored 0.493.
- The engineer approved slice 9 on 2026-12-02 regardless of this score and set abort gate 3 aside. The `pi` entry stays `holds: false`, so Pi and OMP cards show `score unproven`.
- Epic E11 labels new, varied sessions, split by session into train and holdout. These 37 stops stay holdout.
