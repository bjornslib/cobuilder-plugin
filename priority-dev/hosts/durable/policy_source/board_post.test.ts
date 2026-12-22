import { mkdtemp, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { evaluate } from "../../../core/policy_execution/evaluate.ts";
import type { Policy as CorePolicy } from "../../../core/policy_execution/priority_policy.ts";
import { BROKEN_JSON, CORE_POLICY_FILE, editByHand, loadOpenPolicySource, type PolicySource } from "../test_support/policy_source_modules.ts";

// ADR-0056, the migration: a policy file of an earlier version gets `board-post` in the kinds of orchestrator-reply when the host opens it,
// so the answer switch of the engineer controls the posts of the orchestrator. Real files in a temp folder.

const NOW = 1_700_000_000_000;
const DECIDER = { url: "http://127.0.0.1:62610/decide", allow_at: 0.9 };

type Rule = { id: string; kinds: string[]; verdict: string; scope?: string; [field: string]: unknown };

let dir: string;
let file: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "policy-source-board-"));
	file = join(dir, "store.sqlite.policy.json");
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

const replyRule = (verdict: string, more: Record<string, unknown> = {}): Rule => ({ id: "orchestrator-reply", kinds: ["reply"], verdict, scope: "steer", ...more });

/** The rule that the host appends to a file with none, so these fixtures hold it. */
const BOARD_STEER: Rule = { id: "board-steer", kinds: ["board-steer"], verdict: "ALLOW" };

/** A file that the engineer edited: fields and rules that the core file does not hold. */
const oldFile = (reply: Rule) => ({
	version: 1,
	note: "mine",
	rules: [{ id: "continue-nudge", kinds: ["continue"], verdict: "ASK" }, reply, { id: "my-rule", kinds: ["notify"], verdict: "DENY", note: "no pings" }, BOARD_STEER],
});

async function openSource(): Promise<PolicySource> {
	const openPolicySource = await loadOpenPolicySource();
	return openPolicySource({ file, defaultFile: CORE_POLICY_FILE, now: () => NOW, log: () => {} });
}

const fileData = () => JSON.parse(readFileSync(file, "utf8")) as ReturnType<typeof oldFile>;

const postDecision = (source: PolicySource) =>
	evaluate({ kind: "board-post", payload: { action: "post", text: "hello" }, author: "orchestrator" }, { newest: null, readingHash: "" }, source.current() as unknown as CorePolicy);

describe("opening a policy file with no board-post in orchestrator-reply", () => {
	it.each([
		["ALLOW", replyRule("ALLOW")],
		["ASK", replyRule("ASK")],
		["DENY", replyRule("DENY")],
		["DECIDE with a decider", replyRule("DECIDE", { decider: DECIDER })],
	])("adds it to the rule at %s, and keeps every other field and rule", async (_name, reply) => {
		editByHand(file, oldFile(reply));
		await openSource();
		expect(fileData()).toEqual(oldFile({ ...reply, kinds: ["reply", "board-post"] }));
	});

	it("lets the answer switch control board-post", async () => {
		editByHand(file, oldFile(replyRule("ALLOW")));
		const source = await openSource();
		expect(postDecision(source)).toMatchObject({ verdict: "ALLOW", rule_id: "orchestrator-reply" });
		await source.setAnswers(false, "engineer");
		expect(postDecision(source)).toMatchObject({ verdict: "ASK", rule_id: "orchestrator-reply" });
		await source.setAnswers(true, "engineer");
		expect(postDecision(source)).toMatchObject({ verdict: "ALLOW", rule_id: "orchestrator-reply" });
	});
});

describe("opening a policy file that needs no change", () => {
	// One line, which no rewrite by the host gives.
	it.each([
		["has no rule orchestrator-reply", JSON.stringify({ version: 1, rules: [{ id: "my-rule", kinds: ["reply"], verdict: "ASK" }, BOARD_STEER] })],
		["lists board-post already", JSON.stringify(oldFile({ ...replyRule("ASK"), kinds: ["reply", "board-post"] }))],
		["is not JSON", BROKEN_JSON],
		["holds an invalid rule", JSON.stringify(oldFile(replyRule("MAYBE")))],
	])("leaves the bytes of a file that %s", async (_name, text) => {
		editByHand(file, text);
		(await openSource()).current();
		expect(readFileSync(file, "utf8")).toBe(text);
	});
});
