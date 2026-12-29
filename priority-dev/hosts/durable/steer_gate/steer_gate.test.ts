import { describe, expect, it } from "vitest";
import {
	CHILD_ID,
	CONTINUE_TEXT,
	continueCall,
	loadReplyAskGate,
	loadSteerGate,
	REPLY_TEXT,
	stateOf,
	steerableReading,
} from "../test_support/steer_gate_modules.ts";

// Slice 9, the steer gate. Epic E5 (slice 11) replaced the fixed rule list by evaluate; its DENY ids and the ALLOW id are kept, and the ALLOW now needs score_holds.
// The fixed rule list ran in this order: the first DENY wins, then ASK, then ALLOW, and no match gives ASK.
//   1 the child is not a known team lead -> DENY      2 the newest Reading has needs_human -> DENY, for a continue step only
//   3 the text is a D1 step of kind continue -> ALLOW, and since E5 only with score_holds true
// openrig-borrowings slice 2 (ADR-0065) took out the rules for a stale Reading and for the length, and the deny for an abstention.
// The rule ids are the reading of slice 9: kebab-case names. `steer-d1-continue` and `no-match` are the ids that
// test_support/waiting_work_documents.ts already uses for the report of slice 3.

describe("the one unpressed ALLOW: a D1 continue step sent unchanged", () => {
	it("allows the continue step that the host finds in the text, and names rule steer-d1-continue", async () => {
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

	it("gives ASK for an edited text", async () => {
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
		const decision = steerGate({ childId: CHILD_ID, text: "Please also update the README." }, stateOf([steerableReading()]));
		expect(decision).toMatchObject({ verdict: "ASK", ruleId: "no-match" });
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

	it("rule 2: does not deny a continue step for an abstention, which judged nothing", async () => {
		const steerGate = await loadSteerGate();
		const reading = steerableReading({ needs_human: null, abstain: { reason: "model_error" } });
		expect(steerGate(continueCall(), stateOf([reading])).verdict).not.toBe("DENY");
	});

	it("does not deny a steer for its length", async () => {
		const steerGate = await loadSteerGate();
		const decision = steerGate({ childId: CHILD_ID, text: "x".repeat(20_000) }, stateOf([steerableReading()]));
		expect(decision).toMatchObject({ verdict: "ALLOW", ruleId: "orchestrator-reply" });
	});
});

describe("the first DENY wins", () => {
	it("rule 1 comes before rule 2", async () => {
		const steerGate = await loadSteerGate();
		const decision = steerGate(continueCall({ childId: "team-lead-99" }), stateOf([steerableReading({ needs_human: true })]));
		expect(decision.ruleId).toBe("unknown-team-lead");
	});
});

describe("the action hash", () => {
	it("is the same string for the same call on the same state", async () => {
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
		// The same call, with a score that does not hold: the same steer, so the same kind of action for evaluate.
		const unproven = steerableReading({}, { reading: { ...steerableReading().reading, score_holds: false } });
		const asked = steerGate(continueCall(), stateOf([unproven]));
		expect(asked.verdict).toBe("ASK");
		expect(asked.actionHash).toBe(allowed.actionHash);
	});

	it("changes when the child or the text changes", async () => {
		const steerGate = await loadSteerGate();
		const base = steerGate(continueCall(), stateOf([steerableReading()])).actionHash;
		const otherChild = steerGate(continueCall({ childId: "team-lead-8" }), stateOf([steerableReading({}, { childId: "team-lead-8" })])).actionHash;
		const otherText = steerGate(continueCall({ text: `${CONTINUE_TEXT} Twice.` }), stateOf([steerableReading()])).actionHash;
		expect(new Set([base, otherChild, otherText]).size).toBe(3);
	});

	it("keeps child and text apart, so moving a character between them changes the hash", async () => {
		const steerGate = await loadSteerGate();
		const left = steerGate({ childId: "a", text: "bc" }, stateOf([steerableReading({}, { childId: "a" })])).actionHash;
		const right = steerGate({ childId: "ab", text: "c" }, stateOf([steerableReading({}, { childId: "ab" })])).actionHash;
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
