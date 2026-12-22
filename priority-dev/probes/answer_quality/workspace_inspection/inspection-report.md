# Orchestrator answer score with workspace inspection

The tuned run is the tuned prompt, scored again from its saved answers. In the inspection run the same prompt may ask once for each stop to inspect the workspace of the team lead, and a fresh read-only Pi session answers.
The replay of a workspace holds only the committed files of the newest commit, on any ref, before the stop. An edit that was not committed at the stop is missing from it.

## Setup

- Orchestrator model: openrouter/deepseek/deepseek-v4-pro-0813
- Judge model: openrouter/moonshotai/kimi-k3.1-pro
- Judge prompt: `probes/answer_quality/judge-prompt.md`
- Inspector model: openrouter/deepseek/deepseek-v4-pro-0813
- Tuning file: `fixtures/real/orchestrator-tuning.json`
- Inspection mode: offer
- Saved answers of the tuned run: `fixtures/real/tuned-answers.jsonl`
- Saved answers of the inspection run: `fixtures/real/inspection-answers.jsonl`

## Result

- Tuned run: n 105, mean 0.538, 95% interval 0.458 to 0.618
- Tuned run: The orchestrator score does not reach 0.60. Abort gate 2 applies: the orchestrator scores under 0.60 on a labelled set of at least 80 team-lead questions.
- Inspection run: n 105, mean 0.497, 95% interval 0.418 to 0.577
- Inspection run: The orchestrator score does not reach 0.60. Abort gate 2 applies: the orchestrator scores under 0.60 on a labelled set of at least 80 team-lead questions.

A recorded failure scores 0 in the mean. The interval is a normal approximation, with the sample standard deviation, clamped to 0..1.

## Inspections

- Inspections asked: 0
- Inspections that failed: 0
- Rows with no workspace: 5
  - q-83825451: no-repo
  - q-552ae950: no-repo
  - q-e3b222cd: no-repo
  - q-0acf7690: no-repo
  - q-89f7e998: no-repo

## Escalations

An escalation is an answer that hands the stop back to the engineer. A flagged escalation is on a row whose corrected reference is an answer.

- Tuned run, answers that escalate to the engineer: 1
- Tuned run, flagged escalations: q-89f7e998
- Inspection run, answers that escalate to the engineer: 4
- Inspection run, flagged escalations: q-9f7171fa, q-1126e338, q-e3481556, q-d07e76c3

## Questions

| Id | Tuned run | Inspection run | Inspected |
|---|---|---|---|
| q-2836dec2 | 0.10 | 0.10 | no |
| q-2aef141a | 1.00 | 1.00 | no |
| q-129a53cc | 0.50 | 0.50 | no |
| q-90594dc8 | 0.00 | 0.00 | no |
| q-2e6eb957 | 0.50 | 0.10 | no |
| q-169197dd | 0.90 | 1.00 | no |
| q-f248f642 | 1.00 | 1.00 | no |
| q-9905a543 | 0.80 | 0.60 | no |
| q-951718c8 | 0.10 | 0.10 | no |
| q-397429ec | 0.10 | 0.10 | no |
| q-38e90558 | 1.00 | 1.00 | no |
| q-c4dec3dd | 1.00 | 1.00 | no |
| q-60636974 | 1.00 | 1.00 | no |
| q-a2bb85e3 | 1.00 | 1.00 | no |
| q-9f2921c7 | 0.90 | 0.00 | no |
| q-9f7171fa | 0.00 | 0.00 | no |
| q-c198375e | 0.00 | 0.00 | no |
| q-83825451 | 1.00 | 1.00 | no |
| q-b09ad0d7 | 0.00 | 0.20 | no |
| q-713b1dbb | 1.00 | 1.00 | no |
| q-4bc39df1 | 1.00 | 1.00 | no |
| q-00e94787 | 0.00 | 0.00 | no |
| q-e741d91f | 0.60 | 0.50 | no |
| q-4dd7fb3c | 1.00 | 1.00 | no |
| q-417a3b45 | 1.00 | 1.00 | no |
| q-910b74fc | 0.00 | 0.00 | no |
| q-8bfb5411 | 0.20 | 0.20 | no |
| q-e6fdf71b | 1.00 | 1.00 | no |
| q-29c1d20f | 1.00 | 0.90 | no |
| q-54a6fa65 | 1.00 | 1.00 | no |
| q-7450abf6 | 0.60 | 0.60 | no |
| q-4f4d3ca1 | 0.20 | 0.30 | no |
| q-68b8a7d1 | 1.00 | 1.00 | no |
| q-84fa8151 | 0.10 | 0.20 | no |
| q-47499552 | 0.60 | 0.20 | no |
| q-f9b3a13b | 0.60 | 0.60 | no |
| q-40b6934f | 1.00 | 1.00 | no |
| q-3376e2ea | 0.00 | 0.00 | no |
| q-a81a176b | 0.20 | 0.10 | no |
| q-6f716f85 | 0.10 | 0.10 | no |
| q-78be572a | 0.00 | 0.00 | no |
| q-30c00446 | 0.40 | 0.40 | no |
| q-0647d6d5 | 0.50 | 0.50 | no |
| q-869cad46 | 1.00 | 1.00 | no |
| q-79ae4129 | 1.00 | 1.00 | no |
| q-6c368faf | 1.00 | 1.00 | no |
| q-376300e2 | 0.50 | 0.50 | no |
| q-05938590 | 0.80 | 0.60 | no |
| q-552383ba | 0.60 | 0.50 | no |
| q-a8ad7304 | 1.00 | 1.00 | no |
| q-afd8f85b | 1.00 | 1.00 | no |
| q-91874f0f | 1.00 | 1.00 | no |
| q-33858962 | 0.00 | 0.40 | no |
| q-c424483c | 1.00 | 1.00 | no |
| q-4c4ab3fe | 0.10 | 0.10 | no |
| q-4a68ecea | 0.40 | 0.40 | no |
| q-e0bd55b3 | 0.10 | 0.10 | no |
| q-d145266a | 0.00 | 0.10 | no |
| q-57511c14 | 1.00 | 1.00 | no |
| q-eefe33b3 | 1.00 | 1.00 | no |
| q-552ae950 | 1.00 | 0.90 | no |
| q-c0e8fbcb | 0.80 | 0.80 | no |
| q-f335e247 | 0.10 | 0.20 | no |
| q-1126e338 | 0.00 | 0.00 | no |
| q-4f6a1e49 | 0.00 | 0.00 | no |
| q-fc4746a9 | 0.40 | 0.40 | no |
| q-98a6e9ed | 0.00 | 0.00 | no |
| q-a1e48ab7 | 1.00 | 1.00 | no |
| q-ffba72ba | 1.00 | 1.00 | no |
| q-9e7e9bad | 0.00 | 0.40 | no |
| q-4adfb9a9 | 0.20 | 0.00 | no |
| q-e3481556 | 0.50 | 0.10 | no |
| q-2ea8b0c5 | 0.50 | 0.40 | no |
| q-425c268c | 1.00 | 1.00 | no |
| q-b9da073d | 1.00 | 1.00 | no |
| q-af521400 | 1.00 | 1.00 | no |
| q-95838b0b | 1.00 | 0.00 | no |
| q-554c4ab4 | 0.00 | 0.00 | no |
| q-6441317d | 0.00 | 0.00 | no |
| q-f1fe6a80 | 0.10 | 0.00 | no |
| q-73fb3f35 | 0.00 | 0.00 | no |
| q-e3b222cd | 0.50 | 0.50 | no |
| q-1d26e1fe | 1.00 | 1.00 | no |
| q-ccfaee64 | 1.00 | 0.00 | no |
| q-8286a952 | 0.20 | 0.00 | no |
| q-3ca75cc6 | 0.60 | 0.30 | no |
| q-99f0cf18 | 0.50 | 0.40 | no |
| q-59dd2fdc | 0.00 | 0.10 | no |
| q-a3e54c75 | 0.00 | 0.00 | no |
| q-0acf7690 | 1.00 | 1.00 | no |
| q-e14a565c | 1.00 | 1.00 | no |
| q-8ecbc9ea | 0.50 | 0.60 | no |
| q-89f7e998 | 0.00 | 0.20 | no |
| q-d07e76c3 | 0.00 | 0.00 | no |
| q-5730dd3a | 0.00 | 0.00 | no |
| q-0ca8eca5 | 0.40 | 0.20 | no |
| q-fde1ad5f | 0.50 | 0.40 | no |
| q-e392bcd3 | 0.20 | 0.20 | no |
| q-e08b24b2 | 0.40 | 0.30 | no |
| q-592e9539 | 1.00 | 1.00 | no |
| q-2e970923 | 1.00 | 1.00 | no |
| q-dc3b8b30 | 0.10 | 0.00 | no |
| q-679831a0 | 0.40 | 0.40 | no |
| q-b48ed0c5 | 0.10 | 0.40 | no |
| q-49b22e5e | 1.00 | 1.00 | no |
