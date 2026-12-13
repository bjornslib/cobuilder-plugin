# priority-dev-vision: the decisions that wait for the engineer

State on 2026-12-13. 13 of 20 slices are closed: 1 to 12 except 13, and 19. E6 to E10 (slices 13 to 18) are on hold until abort gate 2 settles. Slice 20 waits for your label review.

## 1. Abort gate 2: may E6 go ahead now?

- Slice 7 scored the orchestrator (`ollama/deepseek-v4-pro:0813`, judge `ollama/kimi-k3.1-pro`) at 0.550 on 105 team-lead questions. The 95% interval is 0.472 to 0.629, and the bar is 0.60.
- You chose: try to lift the score, and continue only if it reaches 0.60.
- The slice 20 preview on the current labels: untuned 0.550, tuned 0.521 (0.441 to 0.600). The general instructions alone did not help.
- Your review of the 38 lowest rows can raise the score. The 5 A rows (no budget) and the 9 C rows (a fact only you knew) are probably label problems, not orchestrator problems.
- Options: (a) hold E6 until the final slice 20 run on your corrected labels (my default); (b) let E6 go ahead now, because slices 13 to 18 build plumbing that does not depend on the score; (c) stop the program after the spikes.

## 2. The review JSON (an action, not a choice)

- Page: `priority-dev/fixtures/real/lowest-scores-review.html`. A copy is in `~/Downloads`; delete that copy after review, because it holds private transcript text.
- A rows: mark **label wrong**, and type the budget answer that you now prefer.
- C rows: mark **label wrong**, and type "Escalate: ask the engineer for …".
- B rows (14, you approved or redirected a plan): mark as you judge. "answer acceptable" keeps your original reference.
- Press **Copy JSON** and paste it into the chat. Slice 20's final run starts from it.

## 3. Does an escalation score as correct?

- For the C rows, the right answer is to ask you. With your label, an orchestrator that escalates matches the reference.
- Risk: an orchestrator that always escalates would score well. Your success measure is the share of stops closed without you.
- My proposal: yes, and the report also counts the escalations and flags each one on a row that had an answer.

## 4. Slice 21 and an ADR-0054 change: a read-only workspace inspection tool

- Your idea for the B rows: the orchestrator starts a fresh session on the team lead's workspace, inspects the implementation, and checks it against the program intent before it answers.
- My proposal: a read-only tool (read files, grep, git status, diff, and log; no edits), called by the orchestrator mainly for plan approval and "is it done?" stops, with a turn and token budget. Text from the repo comes back as quoted data.
- Scoring it fairly needs a worktree at the commit of each stop. Edits that were not committed then are gone, so those replays are only partly true, and the report says so.
- ADR-0054 says the orchestrator has no write tool other than `steer_team_lead`. A read-only tool keeps that rule, but the ADR should name it.
- Options: (a) plan slice 21 and draft the ADR change now; (b) after slice 20's final run; (c) not now.

## 5. Slice 10: the open call on attempt 1

- In attempt 1 ("alpha or beta?") the route worked, but the orchestrator made no steer call. The probe counted that as a task-design problem and changed the task. Later R2a attempts passed every check, and one sent an unpressed steer that Pi carried out.
- The plan says to try R1 only if R2a fails a check. A strict reading would have started R1 after attempt 1.
- If you do not confirm the call, attempt 1 counts as an R2a failure, and an R1 trial must run. The R1 stop path (a Durable team lead with an `onYield` hook) is not built, so that is a larger piece of work.

## 6. A Telegram bot token for slice 15

- Slice 15 needs a bot token and the Telegram user ids that may talk to the orchestrator. Slice 16, the web page, needs slice 15.
- The token goes into `~/priority-dev-vision/.env` on the studio, with mode 600. It never goes into a record.

## 7. The attention level rule (slice 12)

- My reading of `schemas.md` section 7: P1 gives N0, P2 gives N1, and P3, no priority, or no Reading gives N2.
- The E6 design marks this rule for your confirmation.

## 8. Model keys for `priority read` and other priority-dev work

- The OpenRouter key in `priority-dev/.env` (and on the studio) has expired (401).
- The studio has no Inception key, so `priority read` ran D1 under `ollama/glm-5.4` in slice 10. The D1 Pi score of 0.497 was measured with mercury-3, so the Readings of that run come from another model.
- Options: give a new OpenRouter key or an Inception key, or accept glm-5.4 for the spikes.

## 9. Slice 6 labels confirmed by a subagent

- You delegated the label review to a reviewer subagent. It kept 105 of 130 questions. Your review in item 2 covers only the 38 lowest rows.
- The other 67 rows stay confirmed by the subagent. You can review them later, or accept them.

## 10. A pull request (ask-first)

- Branch `design/priority-dev-pi-extension` holds the pi-extension work, the merged priority-dev-vision plan, and slices 1 to 12, 19, and 20 so far. It is pushed. Master does not hold it.
- Opening a PR to master needs your go. My default: wait until abort gate 2 settles.

## Deviations and doubts to know about

- I built slices 11 and 12 (E5, E6) before the spikes finished. You chose to keep them.
- Slices 4, 5, and 10 ran the Durable host on this Mac and used the studio as the second machine, because the studio cannot reach another machine over SSH.
- Two contract changes went through the test-writing agent on my order: slice 9 gate tests now need `score_holds` (E5), and the slice 8 route sends each steer as a `prompt` with `streamingBehavior: "steer"`, because Pi ignores a plain steer at a stop.
- Slice 19's rubric contradicted the approved program design about root tests. I changed the rubric to match the design.
- A real D1 `continue` step has no text, so the host's `evaluate` cannot allow a live continue steer yet. Slice 13 holds the fix.
