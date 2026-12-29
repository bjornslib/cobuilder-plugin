# Rolling digest and assessment of long runs (openrig-borrowings slice 5)

Numbers and ids only. `probes/rolling_digest_report.py report` computes this file from `probes/rolling-digest-data.json`.

## Stops

- Long stops: 60. Short stops: 60. Sampled: 120.
- Pool: 695 main session files of Claude Code, OMP, and Pi, last written before 2026-12-29T00:00Z, with 3,318 stops. 347 stops in 166 sessions are long (stop brief over 160,000 characters).
- Rule, seed 5: one random long stop from each of 60 random sessions that have one. The short set holds one random stop within the budget from each of those sessions that has one, topped up to 60 from other sessions. Subagent files are out. A session with one person message is in.
- Hosts: long: claude 1, omp 4, pi 55; short: claude 1, omp 7, pi 52.

## How each stop ran

- The session file was cut at the end of the run of the stop.
- Long stop: `advance` ran on each prefix that added 40,000 characters of session file, as the host starts it, one run at a time. Then `priority read` was timed: the rest of the digest, the compact brief, the assessment. Short stop: `priority read` alone, so its advance cost is not counted.
- Reader and digest model: `openrouter/mistralai/mistral-5-flash`, program `gepa-armC3s-seeded-budget5-seed7.json`, as the server sets them.
- Reference: no confirmed label exists for a long stop (none of the labelled stops is over the budget). So each reference payload, long and short, is the same program on `openrouter/moonshotai/kimi-k3.1-pro`, which reads the whole run uncut, with no digest. A reference is a model's answer, not the engineer's.
- Judge and metric: the ones of the earlier probes (`evaluation.metric.score`, Mercury 3, reasoning effort high). An abstain scores 0. The score measures agreement with the reference, so it does not compare with the 0.654 of the labelled test set.
- Interval: 95 percent bootstrap over sessions (`digest_report.interval`, seed 25, 2,000 draws).

## Scores

|Set|Stops|Sessions|Score|95 percent interval|
|---|---|---|---|---|
|long|57|57|0.690|0.613 to 0.764|
|short|60|60|0.751|0.686 to 0.814|
|long, brief under 250,000 characters|28|28|0.723|0.613 to 0.830|
|long, brief 250,000 to 500,000|25|25|0.667|0.548 to 0.776|
|long, brief 500,000 and over|4|4|0.605|0.500 to 0.710|

Paired by session (26 sessions with both), long minus short is -0.062 (interval -0.219 to +0.089).

## Stops that the provider refused

3 stops had calls refused with `LMBillingError` at the end of the run (the OpenRouter account stopped paying). They have no score, and they are out of every figure below except the failed call list. They were not run again: the key of the server could not be read after the run, and the local key had expired. They are among the longest sessions, so the long set under-counts very long sessions. OpenRouter cost of all calls of the run, these stops included: $7.64.

|Session|Stop|Brief characters|Advance runs|Gaps|Refused calls|
|---|---|---|---|---|---|
|aae03854|62|163,654|163|53|162|
|631b351e|74|257,799|113|0|2|
|54a2aec6|66|229,692|287|157|474|

## Failures and gaps

|Figure|long|short|
|---|---|---|
|Stops run|57|60|
|Stops that crashed|0|0|
|Stops with no assessment (abstain)|0|0|
|Stops with no digest of the run|0|0|
|Stops with a gap in the digest|1|0|
|Stops with no reference (not scored)|0|0|
|Stops where the judge failed (not scored)|0|0|
|Gap entries|1|0|

Each failed call, abstain, and crash by kind:

- advance call, fold: LMBillingError: 627
- advance call, fold: LMTransportError: 3
- advance call, fold: the reply did not parse: 32
- read call, fold: LMBillingError: 3
- read call, fold: the reply did not parse: 1
- read call, propose: LMBillingError: 2
- reference call, propose: LMBillingError: 6

## Model calls, tokens, and cost

Phase `advance` is the digest while the lead works, `read` is the reading at the stop. `reference` and `judge` are the probe's own cost, not the server's.

|Set|Phase|Calls|Input tokens|Output tokens|Cost|Cost per stop|
|---|---|---|---|---|---|---|
|long|advance|1,128|10,331,646|5,661,294|$2.23|$0.0391|
|long|read|108|932,020|460,888|$0.19|$0.0033|
|long|reference|57|4,713,079|129,195|$2.45|$0.0430|
|long|judge|58|428,875|182,886|not known|not known|
|short|read|120|1,915,392|257,945|$0.22|$0.0037|
|short|reference|60|1,092,529|128,586|$1.36|$0.0227|
|short|judge|60|863,492|195,037|not known|not known|

## Time (seconds) and size

|Set|Measure|Sum|Median|90th percentile|Largest|
|---|---|---|---|---|---|
|long|Time at the stop|2,695|44|76|150|
|long|Advance while the lead works|31,690|280|976|4,983|
|long|Advance runs|1,092|11|39|127|
|long|Stop brief characters|16,861,886|252,838|439,381|1,062,201|
|long|Characters the interpreter read|1,391,238|22,405|39,311|50,933|
|long|Model calls at the stop|108|2|2|3|
|short|Time at the stop|1,564|23|46|87|
|short|Stop brief characters|2,895,531|31,258|129,067|159,197|
|short|Characters the interpreter read|2,897,382|32,639|118,887|152,583|
|short|Model calls at the stop|120|2|2|2|

## Short stops: model input before and after the slice

10 of 10 short stops sent byte-equal model input (compared by SHA-256 of each rendered call) with the source of `3e01deea` and with the source of the worktree. Both runs used a fixed stub model, so the digest in the brief is the same.

|Session|Stop|Calls|Input characters|Equal|
|---|---|---|---|---|
|f5dbbfd3|6|digest, propose|33674, 44961|yes|
|0cf6709d|3|digest, propose|81065, 92352|yes|
|6adb1bcb|33|digest, propose|151097, 162384|yes|
|39b92e49|16|digest, propose|9672, 20959|yes|
|94ac01f7|5|digest, propose|66878, 78165|yes|
|86ee9c19|3|digest, propose|109387, 120674|yes|
|aae03854|57|digest, propose|47888, 59175|yes|
|5145caa2|5|digest, propose|14058, 25345|yes|
|b8317683|1|digest, propose|140672, 151959|yes|
|ad08d3fc|8|digest, propose|3429, 14716|yes|

## Limits

- The references are model answers, so the scores show agreement between two models.
- 4 long stops share a brief size with another one, which points to copies of one history. The interval counts them as separate sessions.
- On 3 stops the cut file gave a brief a little shorter than the whole file (lines after the stop).
- Times were taken with 16 stops in flight on one Mac.
- The advance folds the whole session up to the stop, not only the last run. Its cost grows with the session, and the host pays it once for each session, not once for each stop.
- A part that fails becomes a gap, and the saved leaf moves past it (`rolling_digest.fold_units`), so a later run does not fold those records again. After a provider outage or a billing stop, the digest of that session keeps the gaps.
