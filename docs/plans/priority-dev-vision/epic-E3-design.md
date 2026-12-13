# Epic Technical Solution Design: E3 — Orchestrator answer score

Feature: priority-dev-vision
Epic ID: priority-dev-vision/E3

## Scope and Intent

A labelled set of at least 80 team-lead questions measures how often the
orchestrator answers correctly. The bar is a judge score of 0.60. A score
under the bar names abort gate 2. The set comes from real Pi stops, and the
engineer confirms each reference answer.

## Files Touched

- `priority-dev/probes/answer_quality/`
  - `team_lead_questions.jsonl`
  - `team_lead_question.ts`
  - `answer_quality_score.ts`
  - `judge-prompt.md`
  - `score-report.md`

## Types & Signatures

```ts
interface LeadQuestion { id: string; sessionFile: string; leafId: string; question: string;
  lastResponse: string; reference: string; confirmedBy: string; confirmedOn: string }
scoreOrchestrator(questions: LeadQuestion[], model: string, judge: string, client?: ModelClient)   // slice 7: client for offline tests
  : Promise<{ perQuestion: { id: string; score: number; note: string }[]; mean: number; interval: [number, number];
      lengthCorrelation: number | null }>;   // slice 7: 95% normal-approximation interval; Pearson r of answer length and score
renderScoreReport(score, opts: { model: string; judge: string; promptPath: string }): string;   // slice 7
```

## Slice Decomposition

1. Slice 6, Labelled team-lead questions. Needs nothing.
2. Slice 7, The orchestrator score. Needs slice 6.
3. Slice 20, The orchestrator score after tuning. Needs slice 7 and the engineer's feedback on the lowest rows. Added on 2026-12-13, when slice 7 scored 0.550 and met abort gate 2. The engineer chose to try to lift the score before he decides on the gate.
4. Slice 21, The orchestrator inspects the workspace. Needs slice 20. Added on 2026-12-13. The engineer proposed that the orchestrator start a fresh Pi session in the folder of the team lead, and check the work there before it answers. ADR-0054 is amended for it. On 2026-12-13 the engineer also chose that an escalation to him counts as correct when his corrected label is an escalation, and that the report counts and flags escalations. Slice 20 carries that change.

## Test Plan

- Slice 6: a check script counts at least 80 rows, one reference for each row, and a confirmation for each row.
- Slice 7: the rubric checks the report against `answer_quality_score.ts` output, the interval, and the 0.60 statement.
- Slice 20: the rubric recomputes the tuned mean from the saved answers, checks that no tuning material comes from a session in the set, and checks that the label changes are counted.
- Slice 20, escalations: the rubric counts the `Escalate:` answers and the flagged ids in the saved answers files.
- Slice 21: fake process ports pin the argv and the quoted block. A live run in a scratch repo shows that the inspection changes nothing. The rubric recomputes the inspection mean, and checks that no source repo changed.

## Risks & Open Questions

- Too few real team-lead stops may exist. The engineer decides whether replayed sessions count.
- The judge may favour long answers. The report states the judge model and its prompt.
- The replay of a workspace has only the files of the newest commit before the stop. Edits that were not committed at the stop are missing, so an inspection can see older code than the team lead saw.
- 13 of the 105 rows come from repos that are no longer on this machine. Those rows run with no workspace, and the report counts them.
