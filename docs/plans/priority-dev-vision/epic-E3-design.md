# Epic Technical Solution Design: E3 — Orchestrator answer score

Feature: priority-dev-vision
Epic ID: priority-dev-vision/E3

## Scope and Intent

A labelled set of at least 80 team-lead questions measures how often the
orchestrator answers correctly. The bar is a judge score of 0.60. A score
under the bar names abort gate 2. The set comes from real Pi stops, and the
engineer confirms each reference answer.

## Files Touched

- `priority-dev/probes/orchestrator_answer_quality/`
  - `team_lead_questions.jsonl`
  - `team_lead_question.ts`
  - `answer_quality_score.ts`
  - `judge-prompt.md`
  - `score-report.md`

## Types & Signatures

```ts
interface LeadQuestion { id: string; sessionFile: string; leafId: string; question: string;
  lastResponse: string; reference: string; confirmedBy: string; confirmedOn: string }
scoreOrchestrator(questions: LeadQuestion[], model: string, judge: string)
  : Promise<{ perQuestion: { id: string; score: number; note: string }[]; mean: number; interval: [number, number] }>;
```

## Slice Decomposition

1. Slice 6, Labelled team-lead questions. Needs nothing.
2. Slice 7, The orchestrator score. Needs slice 6.

## Test Plan

- Slice 6: a check script counts at least 80 rows, one reference for each row, and a confirmation for each row.
- Slice 7: the rubric checks the report against `answer_quality_score.ts` output, the interval, and the 0.60 statement.

## Risks & Open Questions

- Too few real team-lead stops may exist. The engineer decides whether replayed sessions count.
- The judge may favour long answers. The report states the judge model and its prompt.
