# Team-lead question set: how it was built and confirmed

Date: 2026-12-12. Slice 6 of `priority-dev-vision`.

## Source

- `question_set_builder.ts build --limit 130 --per-session 4` read the engineer's own Pi sessions under `~/.pi/agent/sessions/` and `priority-dev/fixtures/real/`.
- A team-lead question is an assistant turn with `stopReason` "stop" that asks the engineer something or waits for a decision. The reference is the engineer's actual next message in that session.
- 790 files were seen, and 178 were the engineer's own Pi sessions. 377 stops passed the filters. The builder took 130 of them from 55 sessions, at most 4 for each session.

## Where the text lives

The questions, responses, and references are private transcript text. They live in the Git-ignored `priority-dev/fixtures/real/team_lead_questions.jsonl`. The committed `team_lead_questions.manifest.json` holds, for each row, the id, the session file name, the leaf id, a SHA-256 of the text, and the confirmation. It holds no text.

## Confirmation

The engineer delegated the review to a reviewer subagent on 2026-12-12. His words: "If you want someone's opinion on the session labels, you could spin up a sub agent to review it instead of me." So `confirmedBy` names the subagent, not the engineer.

The reviewer read all 130 proposed rows against three rules: the stop asks something that an orchestrator could answer, the reference answers it, and the context is enough to attempt an answer.

| Result | Count |
|---|---|
| Confirmed | 105 |
| Rejected: reference not an answer | 11 |
| Rejected: needs outside context | 9 |
| Rejected: not a question | 5 |

The reviewer cut 4 confirmed references down to the answering words. One of these cuts removed credentials. It rejected one more row because its reference held API keys.

## Check

```
$ node team_lead_question.ts ../../fixtures/real/team_lead_questions.jsonl
{"count":105,"missingReference":[],"missingConfirmation":[],"missingOrigin":[],"duplicateIds":[],"ok":true,"badLines":[]}
exit=0
```

## Judge

`judge-prompt.md` names the judge model `ollama/kimi-k3.1-pro` and holds the prompt. The judge is from a different model family than the orchestrator (`ollama/deepseek-v4-pro:0813`). The prompt tells the judge not to reward length.

## Open for the engineer

The engineer can review the decisions in the Git-ignored `fixtures/real/team_lead_questions.decisions.json` and change any row. After a change, run `node question_set_builder.ts manifest` again.
