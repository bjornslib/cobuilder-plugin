import { mkdtemp, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { evaluate } from "../../../core/policy_execution/evaluate.ts";
import type { Policy as CorePolicy } from "../../../core/policy_execution/priority_policy.ts";
import { BROKEN_JSON, CORE_POLICY_FILE, editByHand, loadOpenPolicySource, type PolicySource } from "../test_support/policy_source_modules.ts";

// contracts.md "Policy action", epic E5: a policy file with no rule for `board-steer` gets it when the host opens the file. Real files in a temp folder.

const RULE = { id: "board-steer", kinds: ["board-steer"], verdict: "ALLOW" };

let dir: string;
let file: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "policy-source-steer-"));
	file = join(dir, "store.sqlite.policy.json");
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

/** A file that the engineer edited: fields of his own, and a decider with no timeout_ms, which the parser would add. */
const engineerFile = (replyKinds: string[] = ["reply", "board-post"]) => ({
	version: 1,
	note: "mine",
	rules: [
		{ id: "orchestrator-reply", kinds: replyKinds, verdict: "DECIDE", scope: "steer", decider: { url: "http://127.0.0.1:62610/decide", allow_at: 0.9 } },
		{ id: "my-rule", kinds: ["notify"], verdict: "DENY", note: "no pings" },
	],
});

const withRule = (data: ReturnType<typeof engineerFile>) => ({ ...data, rules: [...data.rules, RULE] });

async function openSource(): Promise<PolicySource> {
	const openPolicySource = await loadOpenPolicySource();
	return openPolicySource({ file, defaultFile: CORE_POLICY_FILE, now: () => 1_700_000_000_000, log: () => {} });
}

const fileData = () => JSON.parse(readFileSync(file, "utf8")) as unknown;

describe("opening a policy file with no rule for board-steer", () => {
	it("appends the rule, and keeps every other field and rule", async () => {
		editByHand(file, engineerFile());
		const source = await openSource();
		expect(fileData()).toEqual(withRule(engineerFile()));
		const action = { kind: "board-steer", payload: { childId: "team-lead-7", threadId: "t1", lastMessageId: "m1", text: "Read board thread t1" }, author: "host" as const };
		expect(evaluate(action, { newest: null, readingHash: "", teamLeads: ["team-lead-7"] }, source.current() as unknown as CorePolicy)).toMatchObject({ verdict: "ALLOW", rule_id: "board-steer" });
	});

	it("appends it once", async () => {
		editByHand(file, engineerFile());
		await openSource();
		const first = readFileSync(file, "utf8");
		await openSource();
		expect(fileData()).toEqual(withRule(engineerFile()));
		expect(readFileSync(file, "utf8")).toBe(first);
	});

	it("also adds board-post to a file of the version before it", async () => {
		editByHand(file, engineerFile(["reply"]));
		await openSource();
		expect(fileData()).toEqual(withRule(engineerFile()));
	});
});

describe("opening a policy file that gets no board-steer rule", () => {
	const holding = (rule: Record<string, unknown>) => JSON.stringify({ version: 1, rules: [rule] });

	// One line, which no rewrite by the host gives.
	it.each([
		["holds the rule at DENY", holding({ ...RULE, verdict: "DENY" })],
		["holds a rule of his own for the kind", holding({ id: "my-wakes", kinds: ["notify", "board-steer"], verdict: "ASK" })],
		["uses the id board-steer for another kind", holding({ ...RULE, kinds: ["notify"] })],
		["is not JSON", BROKEN_JSON],
		["holds an invalid rule", holding({ id: "my-rule", kinds: ["reply"], verdict: "MAYBE" })],
	])("leaves the bytes of a file that %s", async (_name, text) => {
		editByHand(file, text);
		(await openSource()).current();
		expect(readFileSync(file, "utf8")).toBe(text);
	});
});
