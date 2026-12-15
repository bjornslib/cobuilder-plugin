import { describe, expect, it } from "vitest";
import { DECIDE_RULE_ID, deciderRule, loadDeciderGate } from "../test_support/decider_modules.ts";
import { CHILD_ID, continueCall, loadReplyAskGate, loadSteerGate, NEWEST_HASH, REPLY_TEXT, stateOf, steerableReading } from "../test_support/steer_gate_modules.ts";

// policy-deciders slice 4: GateDecision gains `decider?: DeciderRule`. The gate sets it from the `decider` field that evaluate gives for a winning DECIDE
// rule, and the verdict stays ASK, because the gate never asks the decider: the steer tool does (steer_decider.ts).

const STATE = stateOf([steerableReading()]);
const reply = { childId: CHILD_ID, text: REPLY_TEXT, followsD1: false, readingHash: NEWEST_HASH };
const DECIDER = deciderRule("http://127.0.0.1:62610/decide", { auth_env: "DECIDER_KEY" });

describe("a steer under a DECIDE rule", () => {
	it("gives ASK, the rule id, and the decider of the rule", async () => {
		const gate = await loadDeciderGate(DECIDER);
		expect(gate(reply, STATE)).toMatchObject({ verdict: "ASK", ruleId: DECIDE_RULE_ID, readingHash: NEWEST_HASH, decider: DECIDER });
	});

	it("keeps the same action hash as a steer under an ALLOW rule, which names the steer and never the verdict", async () => {
		const decide = (await loadDeciderGate(DECIDER))(reply, STATE);
		const allow = (await loadSteerGate())(reply, STATE);
		expect(allow.verdict).toBe("ALLOW");
		expect(decide.actionHash).toBe(allow.actionHash);
	});
});

describe("a steer under another rule has no decider field", () => {
	it("an ALLOW of orchestrator-reply", async () => {
		const decision = (await loadSteerGate())(reply, STATE);
		expect(decision.verdict).toBe("ALLOW");
		expect("decider" in decision).toBe(false);
	});

	it("an ASK of orchestrator-reply", async () => {
		const decision = (await loadReplyAskGate())(reply, STATE);
		expect(decision.verdict).toBe("ASK");
		expect("decider" in decision).toBe(false);
	});

	it("the unpressed continue of a D1 step", async () => {
		const decision = (await loadSteerGate())(continueCall(), STATE);
		expect(decision).toMatchObject({ verdict: "ALLOW", ruleId: "steer-d1-continue" });
		expect("decider" in decision).toBe(false);
	});
});
