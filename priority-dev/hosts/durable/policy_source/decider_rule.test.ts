import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BROKEN_JSON, corePolicyData, editByHand, loadOpenPolicySource, type PolicySource } from "../test_support/policy_source_modules.ts";

// policy-deciders slice 3, a rule asks a decider. The source loads the policy file with parsePolicyFile, so a DECIDE rule with a valid
// decider loads, and the answer switch is `on` for a DECIDE verdict of orchestrator-reply (contracts.md, GET /api/state).
// An invalid decider rule makes the file not load: the policy has no file rules, and the state is `error` with the rule id in the reason.

const NOW = 1_700_000_000_000;
const DECIDER = { url: "http://127.0.0.1:62610/decide", timeout_ms: 800, auth_env: "DECIDER_KEY", allow_at: 0.9, deny_at: 0.2 };

let dir: string;
let file: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "policy-source-decider-"));
	file = join(dir, "store.sqlite.policy.json");
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

/** The core policy file with the rule orchestrator-reply replaced by `reply`. */
function fileWithReply(reply: Record<string, unknown>): string {
	const core = corePolicyData();
	const rules = core.rules.map((rule) => (rule.id === "orchestrator-reply" ? reply : rule));
	return `${JSON.stringify({ ...core, rules }, null, 2)}\n`;
}

const decideReply = (decider: Record<string, unknown> | undefined) => ({
	id: "orchestrator-reply",
	kinds: ["reply"],
	verdict: "DECIDE",
	scope: "steer",
	...(decider === undefined ? {} : { decider }),
});

async function openSource(text: string): Promise<PolicySource> {
	editByHand(file, text);
	const openPolicySource = await loadOpenPolicySource();
	return openPolicySource({ file, defaultFile: file, now: () => NOW, log: () => {} });
}

const ruleOf = (source: PolicySource, id: string) => source.current().rules.find((rule) => rule.id === id) as Record<string, unknown> | undefined;

describe("a DECIDE rule in the policy file", () => {
	it("loads: the policy lists the rule with the verdict DECIDE and its decider", async () => {
		const source = await openSource(fileWithReply(decideReply(DECIDER)));
		expect(ruleOf(source, "orchestrator-reply")).toMatchObject({ verdict: "DECIDE", scope: "steer", decider: DECIDER });
	});

	it("gives the answer switch on for a DECIDE verdict of orchestrator-reply", async () => {
		const source = await openSource(fileWithReply(decideReply(DECIDER)));
		expect(source.answerSwitch()).toEqual({ state: "on" });
	});

	it("keeps the other rules of the file", async () => {
		const source = await openSource(fileWithReply(decideReply(DECIDER)));
		const ids = source.current().rules.map((rule) => rule.id);
		for (const rule of corePolicyData().rules) expect(ids).toContain(rule.id);
	});

	it("gives the default timeout_ms of 800 to a decider that has none", async () => {
		const source = await openSource(fileWithReply(decideReply({ url: DECIDER.url, allow_at: 0.9 })));
		expect(ruleOf(source, "orchestrator-reply")).toMatchObject({ decider: { url: DECIDER.url, allow_at: 0.9, timeout_ms: 800 } });
	});

	it("follows a hand edit from ASK to DECIDE and back, with no new source", async () => {
		const source = await openSource(fileWithReply({ id: "orchestrator-reply", kinds: ["reply"], verdict: "ASK", scope: "steer" }));
		expect(source.answerSwitch().state).toBe("off");
		editByHand(file, fileWithReply(decideReply(DECIDER)));
		expect(ruleOf(source, "orchestrator-reply")).toMatchObject({ verdict: "DECIDE", decider: DECIDER });
		expect(source.answerSwitch().state).toBe("on");
		editByHand(file, fileWithReply({ id: "orchestrator-reply", kinds: ["reply"], verdict: "ASK", scope: "steer" }));
		expect(ruleOf(source, "orchestrator-reply")).toMatchObject({ verdict: "ASK" });
		expect(source.answerSwitch().state).toBe("off");
	});

	it("an invalid decider does not load: no file rules, the state error, and the reason names the rule", async () => {
		const logged: string[] = [];
		editByHand(file, fileWithReply(decideReply({ ...DECIDER, allow_at: 2 })));
		const openPolicySource = await loadOpenPolicySource();
		const source = openPolicySource({ file, defaultFile: file, now: () => NOW, log: (message) => logged.push(message) });
		const coreIds = corePolicyData().rules.map((rule) => rule.id);
		expect(source.current().rules.filter((rule) => coreIds.includes(rule.id))).toEqual([]);
		expect(source.answerSwitch().state).toBe("error");
		expect(source.answerSwitch().error).toContain("orchestrator-reply");
		expect(logged).toHaveLength(1);
		expect(logged[0]).toContain("orchestrator-reply");
	});

	it.each([
		["no decider", undefined],
		["a url that is not http or https", { ...DECIDER, url: "ftp://127.0.0.1/decide" }],
		["a timeout_ms of 0", { ...DECIDER, timeout_ms: 0 }],
		["a deny_at above allow_at", { ...DECIDER, deny_at: 0.95 }],
		["an auth_env in lower case", { ...DECIDER, auth_env: "decider_key" }],
	])("a DECIDE rule with %s gives the state error", async (_name, decider) => {
		const source = await openSource(fileWithReply(decideReply(decider)));
		expect(source.answerSwitch().state).toBe("error");
		expect(source.answerSwitch().error).toContain("orchestrator-reply");
	});

	it("a decider on an ALLOW rule gives the state error", async () => {
		const source = await openSource(fileWithReply({ id: "orchestrator-reply", kinds: ["reply"], verdict: "ALLOW", scope: "steer", decider: DECIDER }));
		expect(source.answerSwitch().state).toBe("error");
	});

	it("the file that is fixed by hand loads again", async () => {
		const source = await openSource(BROKEN_JSON);
		expect(source.answerSwitch().state).toBe("error");
		editByHand(file, fileWithReply(decideReply(DECIDER)));
		expect(source.answerSwitch().state).toBe("on");
	});

	// Main agent, 2026-12-16: the switch turns a DECIDE rule off to ASK and keeps the decider, and turns it on again to DECIDE.
	it("the answer switch turns a DECIDE rule off to ASK and on again to DECIDE, and keeps the decider", async () => {
		const source = await openSource(fileWithReply(decideReply(DECIDER)));
		expect(await source.setAnswers(false, "engineer")).toBe("off");
		expect(ruleOf(source, "orchestrator-reply")).toMatchObject({ verdict: "ASK", decider: DECIDER });
		expect(await source.setAnswers(true, "engineer")).toBe("on");
		expect(ruleOf(source, "orchestrator-reply")).toMatchObject({ verdict: "DECIDE", decider: DECIDER });
	});
});
