import { describe, expect, it } from "vitest";
import { deciderRule, loadAnswerOf } from "../test_support/decider_modules.ts";

// policy-deciders slice 4, answerOf: the parsed body of an answer becomes ALLOW, ASK, or DENY (contracts.md, "The decider contract").
// `verdict` is read first. A verdict that is not ALLOW, ASK, or DENY gives ASK. With no `verdict`, a number `allow_probability` from 0 to 1 gives
// ALLOW at or above allow_at, DENY under deny_at (when the rule has one), and ASK between. Anything else gives ASK. `detail` is always a string.

const RULE = deciderRule("http://127.0.0.1:62610/decide", { allow_at: 0.9, deny_at: 0.2 });
const { deny_at: _deny, ...NO_DENY } = RULE;

describe("the verdict form", () => {
	it.each(["ALLOW", "ASK", "DENY"] as const)("gives %s for the verdict of the same name", async (verdict) => {
		const answerOf = await loadAnswerOf();
		expect(answerOf({ verdict }, RULE).answer).toBe(verdict);
	});

	it.each(["MAYBE", "allow", "Deny", "", "DECIDE", 1, true, null, ["ALLOW"]])("gives ASK for the unknown verdict %j", async (verdict) => {
		const answerOf = await loadAnswerOf();
		expect(answerOf({ verdict }, RULE).answer).toBe("ASK");
	});

	it("uses the verdict when the body has both keys", async () => {
		const answerOf = await loadAnswerOf();
		expect(answerOf({ verdict: "DENY", allow_probability: 0.99 }, RULE).answer).toBe("DENY");
		expect(answerOf({ verdict: "ALLOW", allow_probability: 0.01 }, RULE).answer).toBe("ALLOW");
	});

	it("gives ASK for an unknown verdict even when allow_probability would allow", async () => {
		const answerOf = await loadAnswerOf();
		expect(answerOf({ verdict: "MAYBE", allow_probability: 0.99 }, RULE).answer).toBe("ASK");
	});
});

describe("the probability form", () => {
	it.each([
		[1, "ALLOW"],
		[0.94, "ALLOW"],
		[0.9, "ALLOW"],
		[0.89, "ASK"],
		[0.5, "ASK"],
		[0.2, "ASK"],
		[0.19, "DENY"],
		[0, "DENY"],
	] as const)("with allow_at 0.9 and deny_at 0.2, %s gives %s", async (allow_probability, expected) => {
		const answerOf = await loadAnswerOf();
		expect(answerOf({ allow_probability }, RULE).answer).toBe(expected);
	});

	it.each([
		[0.95, "ALLOW"],
		[0.5, "ASK"],
		[0, "ASK"],
	] as const)("with no deny_at, %s gives %s", async (allow_probability, expected) => {
		const answerOf = await loadAnswerOf();
		expect(answerOf({ allow_probability }, NO_DENY).answer).toBe(expected);
	});

	it.each([1.5, -0.1, "0.95", null, true, [0.95], {}])("gives ASK for the allow_probability %j, which is not a number from 0 to 1", async (allow_probability) => {
		const answerOf = await loadAnswerOf();
		expect(answerOf({ allow_probability }, RULE).answer).toBe("ASK");
	});
});

describe("any other body", () => {
	it.each([{}, { other: 1 }, null, undefined, [], "ALLOW", 0.99, true])("gives ASK for the body %j, with a detail", async (body) => {
		const answerOf = await loadAnswerOf();
		const result = answerOf(body, RULE);
		expect(result.answer).toBe("ASK");
		expect(typeof result.detail).toBe("string");
	});

	it("gives a string detail for an answer that is not ASK too", async () => {
		const answerOf = await loadAnswerOf();
		expect(typeof answerOf({ verdict: "ALLOW" }, RULE).detail).toBe("string");
		expect(typeof answerOf({ allow_probability: 0.01 }, RULE).detail).toBe("string");
	});
});
