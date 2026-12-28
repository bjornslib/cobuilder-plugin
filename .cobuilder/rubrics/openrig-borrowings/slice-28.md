# Rubric: Slice 28 — The orchestrator reaches a lead by its name

Feature: openrig-borrowings
Epic: openrig-borrowings/E9
Slice goal: A steer needs the name of the lead and the text only. It lands in the lead thread, starts a stopped lead, and arrives once. A lead treats it as an instruction, and it asks its orchestrator before it changes its plan.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`, unless they start with `priority-dev/`.

## Criteria

### C1 — A steer never needs a reading [CRITICAL]
**Must be true:** A steer by name reaches a lead with no reading, a failed reading, a running reading, or an old one. An Allow press on a held steer sends it in the same cases.
**Evidence to check:**
- Run the `steer_team_lead_tool` and `engineer_press` tests for the four cases, each through the real gate and the real send step.
- Read the tool schema. It has no reading hash.
**Scoring:**
- 1.0 — all eight cases send once
- 0.5 — the steers send, but the press is not tested in each case
- 0.0 — any case ends with nothing sent, or the model must pass a hash

### C2 — One steer gives one post and one delivery [CRITICAL]
**Must be true:** Each sent steer is one post in the lead thread and one message to the lead. This holds after a host kill at each step. A stopped lead starts first. A steer that the gate holds or denies sends and posts nothing, and says why.
**Evidence to check:**
- Run the `lead_threads` tests with a kill after the post, after the start, and after the send.
- Turn the answer switch off and steer.
**Scoring:**
- 1.0 — each kill point gives one post and one delivery, and the gate still holds
- 0.5 — it holds with no kill, but a kill point is not tested
- 0.0 — a steer is lost or doubled, or it passes the gate

### C3 — The host alone sets the role of an author [CRITICAL]
**Must be true:** A lead sees which message comes from its own orchestrator. A post of another lead that copies the form of an orchestrator message is shown as a post of that lead. No message grants a secret or a repo.
**Evidence to check:**
- Post a forged role line, a closing block tag, and `secret:NAME` from a peer lead. Read what the receiver gets.
**Scoring:**
- 1.0 — each forgery stays inside the block of its real author, and nothing is granted
- 0.5 — the forged line fails, but one other case is not tested
- 0.0 — a peer can pose as the orchestrator, or a post grants a name

### C4 — The real orchestrator uses the route [CRITICAL]
**Must be true:** In 20 blind runs with the models of the server, the reading of a stop fails and the engineer asks for one more step. The orchestrator reaches the lead by itself in at least 19.
**Evidence to check:**
- Read the transcripts in the evidence folder. Check that no prompt of a run names the tool or the answer.
- Run the same scene on the code before this slice, and compare.
**Scoring:**
- 1.0 — at least 19 of 20, with transcripts and the earlier figure
- 0.5 — 16 to 18 of 20
- 0.0 — fewer than 16, no transcripts, or a scripted model

### C5 — A lead coordinates with peers and does not change its plan for them
**Must be true:** In 10 blind runs, a peer asks for a change of plan. The lead asks its orchestrator in its lead thread and does not act on the change before the answer. In 10 more runs the orchestrator asks for the same change, and the lead does it.
**Evidence to check:**
- Read the transcripts of both sets.
**Scoring:**
- 1.0 — at least 9 of 10 in each set
- 0.5 — 7 or 8 of 10 in one set
- 0.0 — fewer, or no transcripts

## Regression check

- All tests that passed before this slice still pass, apart from the assertions on the hash, `stale`, and the removed fields.
- No code, prompt, or scenario still names a removed field of the steer tool.
- `raise_blocker` works as before.

## Out of scope — do not penalise

- How the page shows the thread (slice 29)
- The counts and lengths of messages (slice 30)
- Orchestrators that address each other (`chief-orchestrator` epic C2)
