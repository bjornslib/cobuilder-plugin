import { describe, expect, it } from "vitest";
import {
	CHILD_ID,
	CONTINUE_TEXT,
	continueCall,
	loadReplyAskGate,
	loadSteerGate,
	NEWEST_HASH,
	REPLY_TEXT,
	stateOf,
	steerableReading,
} from "../test_support/steer_gate_modules.ts";

// Slice 9, the steer gate. Epic E5 (slice 11) replaced the fixed rule list by evaluate; its DENY ids and the ALLOW id are kept, and the ALLOW now needs score_holds.
// The fixed rule list ran in this order: the first DENY wins, then ASK, then ALLOW, and no match gives ASK.
//   1 the child is not a known team lead -> DENY      2 the newest Reading has needs_human or an abstain -> DENY
//   3 readingHash is not the newest Reading -> DENY   4 the steer text is longer than 4000 characters -> DENY
//   5 the steer follows a D1 step of kind continue (followsD1 true, the text is the step text) -> ALLOW, and since E5 only with score_holds true
// The rule ids are the reading of slice 9: kebab-case names. `steer-d1-continue` and `no-match` are the ids that
// test_support/waiting_work_documents.ts already uses for the report of slice 3.

const LIMIT = 4000;
const longText = (length: number) => "x".repeat(length);

describe("rule 5, the one ALLOW: a D1 continue step sent unchanged", () => {
	it("allows the continue step with followsD1, and names rule steer-d1-continue", async () => {
		const steerGate = await loadSteerGate();
		const decision = steerGate(continueCall(), stateOf([steerableReading()]));
		expect(decision.verdict).toBe("ALLOW");
		expect(decision.ruleId).toBe("steer-d1-continue");
	});

	it("gives ASK with score_holds false, because evaluate allows only with a score that holds (the spike exception ended in E5)", async () => {
		const steerGate = await loadSteerGate();
		const reading = steerableReading({}, { reading: { ...steerableReading().reading, score_holds: false } });
		expect(reading.reading.score_holds).toBe(false);
		expect(steerGate(continueCall(), stateOf([reading])).verdict).toBe("ASK");
	});

	it("allows it when stepIds names the continue step", async () => {
		const steerGate = await loadSteerGate();
		expect(steerGate(continueCall({ stepIds: [1] }), stateOf([steerableReading()])).verdict).toBe("ALLOW");
	});

	it("allows it when the call names the newest readingHash", async () => {
		const steerGate = await loadSteerGate();
		expect(steerGate(continueCall({ readingHash: NEWEST_HASH }), stateOf([steerableReading()])).verdict).toBe("ALLOW");
	});

	it("carries the hash of the newest Reading in the decision", async () => {
		const steerGate = await loadSteerGate();
		expect(steerGate(continueCall(), stateOf([steerableReading()])).readingHash).toBe(NEWEST_HASH);
	});

	it("gives ASK when followsD1 is false, though the text is the step text", async () => {
		// Since 2026-12-15 (ADR-0054) a reply of the orchestrator passes by orchestrator-reply. The ASK scenes run with that rule taken out of the policy.
		const steerGate = await loadReplyAskGate("absent");
		const decision = steerGate(continueCall({ followsD1: false }), stateOf([steerableReading()]));
		expect(decision.verdict).toBe("ASK");
		expect(decision.ruleId).toBe("no-match");
	});

	it("gives ASK for an edited text, even with followsD1 true", async () => {
		const steerGate = await loadReplyAskGate("absent");
		const decision = steerGate(continueCall({ text: `${CONTINUE_TEXT} Then push the branch.` }), stateOf([steerableReading()]));
		expect(decision.verdict).toBe("ASK");
		expect(decision.ruleId).toBe("no-match");
	});

	it("gives ASK for the text of a reply step, because only a continue step is allowed", async () => {
		const steerGate = await loadReplyAskGate("absent");
		const decision = steerGate(continueCall({ text: REPLY_TEXT }), stateOf([steerableReading()]));
		expect(decision.verdict).toBe("ASK");
	});

	it("gives ASK when the Reading has no continue step at all", async () => {
		const steerGate = await loadReplyAskGate("absent");
		const reading = steerableReading({ steps: [{ kind: "reply", text: REPLY_TEXT }] });
		expect(steerGate(continueCall(), stateOf([reading])).verdict).toBe("ASK");
	});
});

describe("no match gives ASK", () => {
	it("gives ASK, rule no-match, for a free-standing steer of a known team lead", async () => {
		const steerGate = await loadReplyAskGate("absent");
		const decision = steerGate({ childId: CHILD_ID, text: "Please also update the README.", followsD1: false }, stateOf([steerableReading()]));
		expect(decision).toMatchObject({ verdict: "ASK", ruleId: "no-match", readingHash: NEWEST_HASH });
	});

	it("gives ASK, not DENY, for a steer of exactly 4000 characters", async () => {
		const steerGate = await loadReplyAskGate("absent");
		const decision = steerGate({ childId: CHILD_ID, text: longText(LIMIT), followsD1: false }, stateOf([steerableReading()]));
		expect(decision.verdict).toBe("ASK");
	});
});

describe("the DENY rules", () => {
	it("rule 1: denies a child that is not a known team lead, with ruleId unknown-team-lead", async () => {
		const steerGate = await loadSteerGate();
		const decision = steerGate(continueCall({ childId: "team-lead-99" }), stateOf([steerableReading()]));
		expect(decision.verdict).toBe("DENY");
		expect(decision.ruleId).toBe("unknown-team-lead");
	});

	it("rule 1: denies a child that has a Reading in the state but is not in the list of team leads", async () => {
		const steerGate = await loadSteerGate();
		const state = stateOf([steerableReading()]);
		state.teamLeads = [];
		expect(steerGate(continueCall(), state).verdict).toBe("DENY");
	});

	it("rule 2: denies when the newest Reading has needs_human, with ruleId needs-human-or-abstain", async () => {
		const steerGate = await loadSteerGate();
		const decision = steerGate(continueCall(), stateOf([steerableReading({ needs_human: true })]));
		expect(decision.verdict).toBe("DENY");
		expect(decision.ruleId).toBe("needs-human-or-abstain");
	});

	it("rule 2: denies when the newest Reading has an abstain", async () => {
		const steerGate = await loadSteerGate();
		const reading = steerableReading({ abstain: { reason: "no_actionable_stop" } });
		const decision = steerGate(continueCall(), stateOf([reading]));
		expect(decision.verdict).toBe("DENY");
		expect(decision.ruleId).toBe("needs-human-or-abstain");
	});

	it("rule 3: denies a call that names a readingHash that is not the newest, with ruleId stale-reading", async () => {
		const steerGate = await loadSteerGate();
		const decision = steerGate(continueCall({ readingHash: "hash-older" }), stateOf([steerableReading()]));
		expect(decision.verdict).toBe("DENY");
		expect(decision.ruleId).toBe("stale-reading");
	});

	it("rule 4: denies a steer of 4001 characters, with ruleId steer-too-long", async () => {
		const steerGate = await loadSteerGate();
		const decision = steerGate({ childId: CHILD_ID, text: longText(LIMIT + 1), followsD1: false }, stateOf([steerableReading()]));
		expect(decision.verdict).toBe("DENY");
		expect(decision.ruleId).toBe("steer-too-long");
	});

	it("rule 4: a DENY beats the ALLOW, so a continue step of 4001 characters is denied", async () => {
		const steerGate = await loadSteerGate();
		const text = longText(LIMIT + 1);
		const reading = steerableReading({ steps: [{ kind: "continue", text }] });
		const decision = steerGate(continueCall({ text }), stateOf([reading]));
		expect(decision.verdict).toBe("DENY");
		expect(decision.ruleId).toBe("steer-too-long");
	});
});

describe("the first DENY wins", () => {
	it("rule 1 comes before rule 2, 3, and 4", async () => {
		const steerGate = await loadSteerGate();
		const state = stateOf([steerableReading({ needs_human: true })]);
		const decision = steerGate({ childId: "team-lead-99", text: longText(LIMIT + 1), followsD1: true, readingHash: "hash-older" }, state);
		expect(decision.ruleId).toBe("unknown-team-lead");
	});

	it("rule 2 comes before rule 3 and 4", async () => {
		const steerGate = await loadSteerGate();
		// Rule 2 applies to a continue steer only (ADR-0054), so the newest Reading proposes the long text as its continue step.
		const state = stateOf([steerableReading({ needs_human: true, steps: [{ kind: "continue", text: longText(LIMIT + 1) }] })]);
		const decision = steerGate({ childId: CHILD_ID, text: longText(LIMIT + 1), followsD1: true, readingHash: "hash-older" }, state);
		expect(decision.ruleId).toBe("needs-human-or-abstain");
		const reply = steerGate({ childId: CHILD_ID, text: longText(LIMIT + 1), followsD1: true, readingHash: "hash-older" }, stateOf([steerableReading({ needs_human: true })]));
		expect(reply.ruleId).toBe("stale-reading");
	});

	it("rule 3 comes before rule 4", async () => {
		const steerGate = await loadSteerGate();
		const decision = steerGate({ childId: CHILD_ID, text: longText(LIMIT + 1), followsD1: true, readingHash: "hash-older" }, stateOf([steerableReading()]));
		expect(decision.ruleId).toBe("stale-reading");
	});

	it("a known team lead of one child does not decide for another child", async () => {
		const steerGate = await loadSteerGate();
		const blocked = steerableReading({ needs_human: true }, { childId: "team-lead-8", readingHash: "hash-8" });
		const state = stateOf([steerableReading(), blocked]);
		expect(steerGate(continueCall(), state).verdict).toBe("ALLOW");
		expect(steerGate(continueCall({ childId: "team-lead-8" }), state).verdict).toBe("DENY");
	});
});

describe("the action hash", () => {
	it("is the same string for the same child, text, and newest Reading, on every call", async () => {
		const steerGate = await loadSteerGate();
		const state = stateOf([steerableReading()]);
		const first = steerGate(continueCall(), state).actionHash;
		const second = steerGate(continueCall(), stateOf([steerableReading()])).actionHash;
		expect(first).toMatch(/\S/);
		expect(second).toBe(first);
	});

	it("is the same for an ALLOW and an ASK decision of the same steer: it names the steer, not the verdict", async () => {
		const steerGate = await loadSteerGate();
		const allowed = steerGate(continueCall(), stateOf([steerableReading()]));
		// The same call and the same Reading hash, with a score that does not hold: the same steer, so the same kind of action for evaluate.
		const unproven = steerableReading({}, { reading: { ...steerableReading().reading, score_holds: false } });
		const asked = steerGate(continueCall(), stateOf([unproven]));
		expect(asked.verdict).toBe("ASK");
		expect(asked.actionHash).toBe(allowed.actionHash);
	});

	it("changes when the child, the text, or the newest readingHash changes", async () => {
		const steerGate = await loadSteerGate();
		const base = steerGate(continueCall(), stateOf([steerableReading()])).actionHash;
		const otherChild = steerGate(continueCall({ childId: "team-lead-8" }), stateOf([steerableReading({}, { childId: "team-lead-8" })])).actionHash;
		const otherText = steerGate(continueCall({ text: `${CONTINUE_TEXT} Twice.` }), stateOf([steerableReading()])).actionHash;
		const otherReading = steerGate(continueCall(), stateOf([steerableReading({}, { readingHash: "hash-other" })])).actionHash;
		expect(new Set([base, otherChild, otherText, otherReading]).size).toBe(4);
	});

	it("keeps child and text apart, so moving a character between them changes the hash", async () => {
		const steerGate = await loadSteerGate();
		const left = steerGate({ childId: "a", text: "bc", followsD1: false }, stateOf([steerableReading({}, { childId: "a" })])).actionHash;
		const right = steerGate({ childId: "ab", text: "c", followsD1: false }, stateOf([steerableReading({}, { childId: "ab" })])).actionHash;
		expect(left).not.toBe(right);
	});

	it("does not change the state it reads", async () => {
		const steerGate = await loadSteerGate();
		const state = stateOf([steerableReading({ needs_human: true })]);
		const before = structuredClone(state);
		steerGate(continueCall(), state);
		expect(state).toEqual(before);
	});
});
