import { existsSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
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
import { childReading, type ChildReading } from "../test_support/stop_delivery_modules.ts";

// Slice 11 (program E5): the steer gate decides by `evaluate` of core/policy_execution, and the fixed rule list of epic E4 is gone.
// `steerGate(call, state)` keeps its signature and its GateDecision shape: { verdict, ruleId, actionHash, readingHash }.
//   verdict <- Decision.verdict, ruleId <- Decision.rule_id, actionHash <- Decision.action_hash, readingHash <- the newest Reading's hash, or "".
// The gate builds one action for evaluate. Its kind is `continue` when the call follows D1 and its text is a `continue` step of the newest Reading,
// and `reply` for any other text. Its payload holds `childId` and `text`. The state holds `newest` ({ reading, readingHash } or null), `readingHash`, and `teamLeads`.
// The one visible change of the rules: rule 5 now needs `score_holds`. The spike exception of epic E4 is over.

const EVALUATE = "../../../core/policy_execution/evaluate.ts";
const RULE_LIST = new URL("./steer_gate_rule_list.ts", import.meta.url);
const LIMIT = 4000;

/** The newest Reading of a team lead that every ADR-0053 guard accepts: `steerableReading()` with `score_holds` true. */
function holdingReading(result: Parameters<typeof steerableReading>[0] = {}, overrides: Partial<ChildReading> = {}, holds: boolean | "absent" = true): ChildReading {
	const { reading } = childReading();
	return steerableReading(result, { reading: { ...reading, score_holds: holds === "absent" ? undefined : holds }, ...overrides });
}

type Decision = { verdict: string; rule_id: string; policy_hash: string; action_hash: string; state_digest: string };
type Evaluate = (action: { kind: string; payload: Record<string, unknown>; author: string }, state: Record<string, unknown>) => Decision;

afterEach(() => {
	vi.doUnmock(EVALUATE);
	vi.resetModules();
});

/** Loads the gate with `evaluate` replaced by `replacement`. A gate that does not call evaluate never reaches it. */
async function gateWithEvaluate(replacement: Evaluate) {
	vi.resetModules();
	vi.doMock(EVALUATE, async (importOriginal) => {
		const real = await importOriginal<Record<string, unknown>>().catch(() => ({}));
		return { ...real, evaluate: replacement };
	});
	return loadSteerGate();
}

describe("the gate calls evaluate, and takes its decision from it", () => {
	it("returns the verdict, the rule id, and the action hash that evaluate gives, and the hash of the newest Reading", async () => {
		const forced: Decision = { verdict: "DENY", rule_id: "forced-by-test", policy_hash: "policy-x", action_hash: "action-forced", state_digest: "digest-x" };
		const evaluate = vi.fn<Evaluate>(() => forced);
		const steerGate = await gateWithEvaluate(evaluate);
		const decision = steerGate(continueCall(), stateOf([holdingReading()]));
		expect(evaluate, "steerGate calls evaluate once").toHaveBeenCalledTimes(1);
		expect(decision).toEqual({ verdict: "DENY", ruleId: "forced-by-test", actionHash: "action-forced", readingHash: NEWEST_HASH });
	});

	it("gives ALLOW when evaluate says ALLOW, with no rule of its own that says otherwise (an unknown child, a Reading that needs a human)", async () => {
		const allow: Decision = { verdict: "ALLOW", rule_id: "forced-allow", policy_hash: "p", action_hash: "a", state_digest: "d" };
		const steerGate = await gateWithEvaluate(() => allow);
		expect(steerGate(continueCall({ childId: "team-lead-99" }), stateOf([holdingReading()])).verdict).toBe("ALLOW");
		expect(steerGate(continueCall(), stateOf([steerableReading({ needs_human: true })])).verdict).toBe("ALLOW");
		expect(steerGate(continueCall({ text: "x".repeat(LIMIT + 1) }), stateOf([holdingReading()])).verdict).toBe("ALLOW");
	});

	it("gives ASK when evaluate says ASK, though the call is a D1 continue step of a Reading that holds", async () => {
		const ask: Decision = { verdict: "ASK", rule_id: "forced-ask", policy_hash: "p", action_hash: "a", state_digest: "d" };
		const steerGate = await gateWithEvaluate(() => ask);
		expect(steerGate(continueCall(), stateOf([holdingReading()]))).toMatchObject({ verdict: "ASK", ruleId: "forced-ask" });
	});

	it("passes evaluate an orchestrator action that holds the child and the text, and a state that holds the newest Reading and the team leads", async () => {
		const evaluate = vi.fn<Evaluate>(() => ({ verdict: "ASK", rule_id: "r", policy_hash: "p", action_hash: "a", state_digest: "d" }));
		const steerGate = await gateWithEvaluate(evaluate);
		const reading = holdingReading();
		steerGate(continueCall(), stateOf([reading], ["team-lead-8"]));
		expect(evaluate, "steerGate calls evaluate once").toHaveBeenCalledTimes(1);
		const [action, state] = evaluate.mock.calls[0] as [Parameters<Evaluate>[0], Record<string, any>];
		expect(action.author).toBe("orchestrator");
		expect(action.payload).toMatchObject({ childId: CHILD_ID, text: CONTINUE_TEXT });
		expect(state.newest).toMatchObject({ readingHash: NEWEST_HASH });
		expect(state.newest.reading).toEqual(reading.reading);
		expect(state.teamLeads).toEqual([CHILD_ID, "team-lead-8"]);
	});

	it("passes a continue action for a D1 continue step, and a reply action for any other text or for followsD1 false", async () => {
		const evaluate = vi.fn<Evaluate>(() => ({ verdict: "ASK", rule_id: "r", policy_hash: "p", action_hash: "a", state_digest: "d" }));
		const steerGate = await gateWithEvaluate(evaluate);
		const state = stateOf([holdingReading()]);
		steerGate(continueCall(), state);
		steerGate(continueCall({ text: `${CONTINUE_TEXT} Then push the branch.` }), state);
		steerGate(continueCall({ followsD1: false }), state);
		steerGate(continueCall({ text: REPLY_TEXT }), state);
		expect(evaluate.mock.calls.map(([action]) => action.kind)).toEqual(["continue", "reply", "reply", "reply"]);
	});

	it("gives the state of the child that the call names, and carries the stepIds and the readingHash of the call", async () => {
		const evaluate = vi.fn<Evaluate>(() => ({ verdict: "ASK", rule_id: "r", policy_hash: "p", action_hash: "a", state_digest: "d" }));
		const steerGate = await gateWithEvaluate(evaluate);
		const other = holdingReading({ needs_human: true }, { childId: "team-lead-8", readingHash: "hash-8" });
		steerGate(continueCall({ stepIds: [1], readingHash: NEWEST_HASH }), stateOf([holdingReading(), other]));
		expect(evaluate, "steerGate calls evaluate once").toHaveBeenCalledTimes(1);
		const [action, state] = evaluate.mock.calls[0] as [Parameters<Evaluate>[0], Record<string, any>];
		expect(action.payload).toMatchObject({ stepIds: [1], readingHash: NEWEST_HASH });
		expect(state.newest.readingHash, "the newest Reading is the one of the named child").toBe(NEWEST_HASH);
	});

	it("passes no newest Reading for a known team lead that has none", async () => {
		const evaluate = vi.fn<Evaluate>(() => ({ verdict: "ASK", rule_id: "r", policy_hash: "p", action_hash: "a", state_digest: "d" }));
		const steerGate = await gateWithEvaluate(evaluate);
		const decision = steerGate(continueCall(), stateOf([], [CHILD_ID]));
		expect(evaluate, "steerGate calls evaluate once").toHaveBeenCalledTimes(1);
		const [, state] = evaluate.mock.calls[0] as [unknown, Record<string, any>];
		expect(state.newest).toBeNull();
		expect(decision.readingHash).toBe("");
	});

	it("keeps its signature: two parameters", async () => {
		const steerGate = await loadSteerGate();
		expect(steerGate.length).toBe(2);
	});
});

describe("the fixed rule list of epic E4 is gone", () => {
	it("deletes steer_gate_rule_list.ts", () => {
		expect(existsSync(RULE_LIST), "steer_gate/steer_gate_rule_list.ts is deleted").toBe(false);
	});
});

describe("through the real evaluate and priority-policy.json", () => {
	it("allows a D1 continue steer when the newest Reading holds, with rule steer-d1-continue", async () => {
		const steerGate = await loadSteerGate();
		const decision = steerGate(continueCall(), stateOf([holdingReading()]));
		expect(decision.verdict).toBe("ALLOW");
		expect(decision.ruleId).toBe("steer-d1-continue");
		expect(decision.readingHash).toBe(NEWEST_HASH);
	});

	it("gives ASK for the same steer when score_holds is false: the spike exception of rule 5 is over", async () => {
		const steerGate = await loadSteerGate();
		const decision = steerGate(continueCall(), stateOf([holdingReading({}, {}, false)]));
		expect(decision).toMatchObject({ verdict: "ASK", ruleId: "guard-allow-conditions" });
	});

	it("gives ASK when score_holds is absent", async () => {
		const steerGate = await loadSteerGate();
		expect(steerGate(continueCall(), stateOf([holdingReading({}, {}, "absent")])).verdict).toBe("ASK");
	});

	it("gives ASK at a question stop, though every other condition holds", async () => {
		const steerGate = await loadSteerGate();
		const { reading } = holdingReading();
		const atQuestion = holdingReading({}, { reading: { ...reading, stop_kind: "question" } });
		expect(steerGate(continueCall(), stateOf([atQuestion]))).toMatchObject({ verdict: "ASK", ruleId: "guard-question-stop" });
	});

	it("gives ASK for the steers that the fixed list already asked about: an edited text, followsD1 false, a reply step, no continue step", async () => {
		// Since 2026-12-15 (ADR-0054) a reply of the orchestrator passes by orchestrator-reply: these scenes run with that rule set to ASK.
		const steerGate = await loadReplyAskGate();
		const state = stateOf([holdingReading()]);
		expect(steerGate(continueCall({ text: `${CONTINUE_TEXT} Then push the branch.` }), state).verdict).toBe("ASK");
		expect(steerGate(continueCall({ followsD1: false }), state).verdict).toBe("ASK");
		expect(steerGate(continueCall({ text: REPLY_TEXT }), state).verdict).toBe("ASK");
		expect(steerGate(continueCall(), stateOf([holdingReading({ steps: [{ kind: "reply", text: REPLY_TEXT }] })])).verdict).toBe("ASK");
	});

	it("keeps the four DENY rules and their ids, with a score that holds", async () => {
		const steerGate = await loadSteerGate();
		const state = stateOf([holdingReading()]);
		expect(steerGate(continueCall({ childId: "team-lead-99" }), state)).toMatchObject({ verdict: "DENY", ruleId: "unknown-team-lead" });
		expect(steerGate(continueCall(), stateOf([holdingReading({ needs_human: true })]))).toMatchObject({ verdict: "DENY", ruleId: "needs-human-or-abstain" });
		expect(steerGate(continueCall(), stateOf([holdingReading({ abstain: { reason: "no_actionable_stop" } })]))).toMatchObject({ verdict: "DENY", ruleId: "needs-human-or-abstain" });
		expect(steerGate(continueCall({ readingHash: "hash-older" }), state)).toMatchObject({ verdict: "DENY", ruleId: "stale-reading" });
		expect(steerGate({ childId: CHILD_ID, text: "x".repeat(LIMIT + 1), followsD1: false }, state)).toMatchObject({ verdict: "DENY", ruleId: "steer-too-long" });
	});

	it("a guard does not turn a DENY into an ASK: needs_human with an unproven score is still DENY", async () => {
		const steerGate = await loadSteerGate();
		const decision = steerGate(continueCall(), stateOf([holdingReading({ needs_human: true }, {}, false)]));
		expect(decision).toMatchObject({ verdict: "DENY", ruleId: "needs-human-or-abstain" });
	});

	it("keeps the first-DENY order: rule 1 before 2, 2 before 3, 3 before 4", async () => {
		const steerGate = await loadSteerGate();
		const long = "x".repeat(LIMIT + 1);
		const blocked = stateOf([holdingReading({ needs_human: true })]);
		expect(steerGate({ childId: "team-lead-99", text: long, followsD1: true, readingHash: "hash-older" }, blocked).ruleId).toBe("unknown-team-lead");
		// Rule 2 applies to a continue steer only (ADR-0054): the reply now meets rule 3 first, and a continue steer of the long step still meets rule 2.
		expect(steerGate({ childId: CHILD_ID, text: long, followsD1: true, readingHash: "hash-older" }, blocked).ruleId).toBe("stale-reading");
		const longStep = stateOf([holdingReading({ needs_human: true, steps: [{ kind: "continue", text: long }] })]);
		expect(steerGate({ childId: CHILD_ID, text: long, followsD1: true, readingHash: "hash-older" }, longStep).ruleId).toBe("needs-human-or-abstain");
		expect(steerGate({ childId: CHILD_ID, text: long, followsD1: true, readingHash: "hash-older" }, stateOf([holdingReading()])).ruleId).toBe("stale-reading");
	});

	it("a Reading of another child does not decide for this child", async () => {
		const steerGate = await loadSteerGate();
		const blocked = holdingReading({ needs_human: true }, { childId: "team-lead-8", readingHash: "hash-8" });
		const state = stateOf([holdingReading(), blocked]);
		expect(steerGate(continueCall(), state).verdict).toBe("ALLOW");
		expect(steerGate(continueCall({ childId: "team-lead-8" }), state).verdict).toBe("DENY");
	});

	it("carries the action hash of evaluate: the same call gives the same hash whatever the verdict, and the hash changes with the child, the text, and the newest Reading", async () => {
		const steerGate = await loadSteerGate();
		const allowed = steerGate(continueCall(), stateOf([holdingReading()]));
		const asked = steerGate(continueCall(), stateOf([holdingReading({}, {}, false)]));
		expect([allowed.verdict, asked.verdict]).toEqual(["ALLOW", "ASK"]);
		expect(asked.actionHash).toBe(allowed.actionHash);
		const otherChild = steerGate(continueCall({ childId: "team-lead-8" }), stateOf([holdingReading({}, { childId: "team-lead-8" })])).actionHash;
		const otherText = steerGate(continueCall({ text: `${CONTINUE_TEXT} Twice.` }), stateOf([holdingReading()])).actionHash;
		const otherReading = steerGate(continueCall(), stateOf([holdingReading({}, { readingHash: "hash-other" })])).actionHash;
		expect(new Set([allowed.actionHash, otherChild, otherText, otherReading]).size).toBe(4);
	});

	it("does not change the state it reads", async () => {
		const steerGate = await loadSteerGate();
		const state = stateOf([holdingReading()]);
		const before = structuredClone(state);
		steerGate(continueCall(), state);
		expect(state).toEqual(before);
	});
});
