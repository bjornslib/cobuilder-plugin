import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync, utimesSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	BROKEN_JSON,
	CORE_POLICY_FILE,
	corePolicyData,
	editByHand,
	loadOpenPolicySource,
	type Policy,
	type PolicySource,
	policyWithReply,
} from "../test_support/policy_source_modules.ts";
import { CHILD_ID, type GateDecision, loadSteerGate, type OrchestratorState, REPLY_TEXT, type SteerCall, stateOf, steerableReading } from "../test_support/steer_gate_modules.ts";

// policy-deciders slice 1, the policy file is the control. The source reads a real file in a temp folder. It copies the core policy file
// to a missing path once, never writes the core file, and reads the file again at the next decision after a hand edit.

const NOW = 1_700_000_000_000;
const sha = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");
const CORE_SHA = sha(CORE_POLICY_FILE);
const CORE_RULE_IDS = corePolicyData().rules.map((rule) => rule.id);

let dir: string;
let file: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "policy-source-"));
	file = join(dir, "store.sqlite.policy.json");
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
	expect(sha(CORE_POLICY_FILE), "the core policy file keeps its bytes").toBe(CORE_SHA);
});

async function openSource(log?: (message: string) => void): Promise<PolicySource> {
	const openPolicySource = await loadOpenPolicySource();
	return openPolicySource({ file, defaultFile: CORE_POLICY_FILE, now: () => NOW, ...(log === undefined ? {} : { log }) });
}

/** A reply of the orchestrator that is not a D1 step: the gate decides it by the rule orchestrator-reply. */
const REPLY: SteerCall = { childId: CHILD_ID, text: REPLY_TEXT, followsD1: false };
const STATE: OrchestratorState = stateOf([steerableReading()]);

async function decideReply(policy: Policy): Promise<GateDecision> {
	const steerGate = (await loadSteerGate()) as unknown as (call: SteerCall, state: OrchestratorState, policy: Policy) => GateDecision;
	return steerGate(REPLY, STATE, policy);
}

const fileRuleIds = (policy: Policy) => policy.rules.map((rule) => rule.id).filter((id) => CORE_RULE_IDS.includes(id));

describe("the copy of the core policy file", () => {
	it("copies the core file to a missing path, with the same bytes", async () => {
		const source = await openSource();
		source.current();
		expect(existsSync(file)).toBe(true);
		expect(sha(file)).toBe(CORE_SHA);
	});

	it("keeps a file that exists, and never copies over it", async () => {
		editByHand(file, policyWithReply("ASK"));
		const before = sha(file);
		const source = await openSource();
		source.current();
		expect(sha(file)).toBe(before);
	});

	it("copies once: a second source on the same path keeps the hand edit", async () => {
		(await openSource()).current();
		editByHand(file, policyWithReply("ASK"));
		const edited = sha(file);
		const again = await openSource();
		again.current();
		expect(sha(file)).toBe(edited);
		expect(again.answerSwitch().state).toBe("off");
	});
});

describe("current()", () => {
	it("decides by the file: a hand edit changes the verdict of the next decision, with the same source", async () => {
		const source = await openSource();
		expect(await decideReply(source.current())).toMatchObject({ verdict: "ALLOW", ruleId: "orchestrator-reply" });
		editByHand(file, policyWithReply("ASK"));
		expect(await decideReply(source.current())).toMatchObject({ verdict: "ASK", ruleId: "orchestrator-reply" });
		editByHand(file, policyWithReply("ALLOW"));
		expect(await decideReply(source.current())).toMatchObject({ verdict: "ALLOW", ruleId: "orchestrator-reply" });
	});

	it("reads the file again when only the mtime changed (an edit of the same size)", async () => {
		editByHand(file, policyWithReply("ALLOW"));
		const source = await openSource();
		expect(await decideReply(source.current())).toMatchObject({ verdict: "ALLOW" });
		const text = readFileSync(file, "utf8");
		const sameSize = text.replace(/("id": "orchestrator-reply",[^}]*"verdict": )"ALLOW"/, '$1"ASK"  ');
		expect(sameSize.length).toBe(text.length);
		expect(sameSize).not.toBe(text);
		const { mtime } = statSync(file);
		editByHand(file, sameSize);
		const later = new Date(mtime.getTime() + 5_000);
		utimesSync(file, later, later);
		expect(await decideReply(source.current())).toMatchObject({ verdict: "ASK", ruleId: "orchestrator-reply" });
	});

	it("gives the policy with no file rules for a file that does not parse, so a reply gets ASK", async () => {
		editByHand(file, BROKEN_JSON);
		const source = await openSource(() => {});
		const policy = source.current();
		expect(fileRuleIds(policy)).toEqual([]);
		expect((await decideReply(policy)).verdict).toBe("ASK");
		expect(source.answerSwitch().state).toBe("error");
		expect(source.answerSwitch().error).toEqual(expect.any(String));
	});

	it.each([
		["a verdict that is not a verdict", { version: 1, rules: [{ id: "orchestrator-reply", kinds: ["reply"], verdict: "MAYBE", scope: "steer" }] }],
		["another version", { ...policyWithReply("ALLOW"), version: 2 }],
		["rules that are not a list", { version: 1, rules: "orchestrator-reply" }],
		["a rule with no kinds", { version: 1, rules: [{ id: "orchestrator-reply", verdict: "ALLOW", scope: "steer" }] }],
	])("gives the policy with no file rules and the state error for a file with %s", async (_name, data) => {
		editByHand(file, JSON.stringify(data));
		const source = await openSource(() => {});
		const policy = source.current();
		expect(fileRuleIds(policy)).toEqual([]);
		expect((await decideReply(policy)).verdict).toBe("ASK");
		expect(source.answerSwitch().state).toBe("error");
	});

	it("logs the reason once for each change of a file that does not load", async () => {
		const logged: string[] = [];
		editByHand(file, BROKEN_JSON);
		const source = await openSource((message) => logged.push(message));
		for (let i = 0; i < 3; i++) source.current();
		expect(logged).toHaveLength(1);
		editByHand(file, `${BROKEN_JSON} "kinds": `);
		for (let i = 0; i < 2; i++) source.current();
		expect(logged).toHaveLength(2);
	});

	it("decides by the file again once a broken file is fixed by hand", async () => {
		editByHand(file, BROKEN_JSON);
		const source = await openSource(() => {});
		source.current();
		editByHand(file, policyWithReply("ALLOW"));
		const policy = source.current();
		expect(fileRuleIds(policy)).toEqual(CORE_RULE_IDS);
		expect(await decideReply(policy)).toMatchObject({ verdict: "ALLOW", ruleId: "orchestrator-reply" });
		expect(source.answerSwitch().state).toBe("on");
	});
});

describe("answerSwitch()", () => {
	it.each([
		["ALLOW", "on"],
		["ASK", "off"],
		["DENY", "custom"],
		["absent", "custom"],
	])("is the state of the rule orchestrator-reply: %s gives %s", async (verdict, state) => {
		editByHand(file, policyWithReply(verdict));
		const source = await openSource();
		source.current();
		expect(source.answerSwitch().state).toBe(state);
	});

	it("follows a hand edit with no new source", async () => {
		const source = await openSource();
		source.current();
		expect(source.answerSwitch().state).toBe("on");
		editByHand(file, policyWithReply("ASK"));
		source.current();
		expect(source.answerSwitch().state).toBe("off");
		editByHand(file, BROKEN_JSON);
		source.current();
		expect(source.answerSwitch().state).toBe("error");
	});
});
