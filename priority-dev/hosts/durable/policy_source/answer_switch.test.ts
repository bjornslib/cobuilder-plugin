import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { evaluate } from "../../../core/policy_execution/evaluate.ts";
import type { Policy as CorePolicy } from "../../../core/policy_execution/priority_policy.ts";
import {
	BROKEN_JSON,
	CORE_POLICY_FILE,
	changesOf,
	editByHand,
	loadOpenPolicySource,
	type PolicySource,
	policyWithReply,
} from "../test_support/policy_source_modules.ts";

// policy-deciders slice 2, the switch on the page. `setAnswers(answers, "engineer")` sets the verdict of the rule orchestrator-reply to
// ALLOW or ASK, keeps every other field and rule, writes `<file>.tmp` and renames it over the file, and then appends one PolicyChange line
// to `<file>.changes.jsonl`. A file whose switch is custom or error refuses the change and is not written. Real files in a temp folder.

const NOW = 1_700_000_000_000;
const sha = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");
const CORE_SHA = sha(CORE_POLICY_FILE);
type FileData = { version: number; rules: { id: string; kinds: string[]; verdict: string; scope?: string }[] };
const fileData = (path: string) => JSON.parse(readFileSync(path, "utf8")) as FileData;
const replyVerdict = (data: { rules: { id: string; verdict: string }[] }) => data.rules.find((rule) => rule.id === "orchestrator-reply")?.verdict;
/** The policy hash that `evaluate` gives for a policy. It does not depend on the action or the state. */
const hashOf = (policy: unknown) => evaluate({ kind: "notify", payload: {}, author: "orchestrator" }, { newest: null, readingHash: "" }, policy as CorePolicy).policy_hash;

let dir: string;
let file: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "answer-switch-"));
	file = join(dir, "store.sqlite.policy.json");
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
	expect(sha(CORE_POLICY_FILE), "the core policy file keeps its bytes").toBe(CORE_SHA);
});

async function openSource(): Promise<PolicySource> {
	const openPolicySource = await loadOpenPolicySource();
	const source = openPolicySource({ file, defaultFile: CORE_POLICY_FILE, now: () => NOW, log: () => {} });
	expect(typeof source.setAnswers, "the policy source has setAnswers").toBe("function");
	return source;
}

describe("setAnswers", () => {
	it.each([
		[false, "ALLOW", "ASK", "off"],
		[true, "ASK", "ALLOW", "on"],
	])("setAnswers(%s) turns orchestrator-reply from %s to %s and resolves with %s", async (answers, from, to, state) => {
		editByHand(file, policyWithReply(from));
		const source = await openSource();
		expect(await source.setAnswers(answers, "engineer")).toBe(state);
		expect(replyVerdict(fileData(file))).toBe(to);
		expect(source.answerSwitch().state).toBe(state);
	});

	it("the next current() decides by the new verdict", async () => {
		const source = await openSource();
		expect(replyVerdict(source.current())).toBe("ALLOW");
		await source.setAnswers(false, "engineer");
		expect(replyVerdict(source.current())).toBe("ASK");
		await source.setAnswers(true, "engineer");
		expect(replyVerdict(source.current())).toBe("ALLOW");
	});

	it("keeps every other rule and every other field, also fields that the host does not read", async () => {
		const base = policyWithReply("ASK");
		const data = { ...base, note: "kept by hand", rules: base.rules.map((rule) => ({ ...rule, why: `why ${rule.id}` })) };
		editByHand(file, JSON.stringify(data, null, 2));
		const source = await openSource();
		await source.setAnswers(true, "engineer");
		const expected = { ...data, rules: data.rules.map((rule) => (rule.id === "orchestrator-reply" ? { ...rule, verdict: "ALLOW" } : rule)) };
		expect(fileData(file)).toEqual(expected);
	});

	it("writes by rename: the file is a new file, and no <file>.tmp stays", async () => {
		editByHand(file, policyWithReply("ALLOW"));
		const before = statSync(file).ino;
		const source = await openSource();
		await source.setAnswers(false, "engineer");
		expect(statSync(file).ino, "a rename puts a new inode at the path").not.toBe(before);
		expect(existsSync(`${file}.tmp`)).toBe(false);
	});

	it("appends one PolicyChange line for each change, with the time, the author engineer, and the policy hash", async () => {
		const source = await openSource();
		expect(changesOf(file)).toEqual([]);
		await source.setAnswers(false, "engineer");
		const offHash = hashOf(source.current());
		await source.setAnswers(true, "engineer");
		const onHash = hashOf(source.current());
		const changes = changesOf(file);
		expect(changes).toEqual([
			{ time: expect.any(String), author: "engineer", answers: false, ruleId: "orchestrator-reply", policyHash: offHash },
			{ time: expect.any(String), author: "engineer", answers: true, ruleId: "orchestrator-reply", policyHash: onHash },
		]);
		for (const change of changes) expect(Date.parse(change.time)).toBe(NOW);
		expect(offHash).not.toBe(onHash);
	});
});

describe("setAnswers refuses a file it cannot switch", () => {
	it.each([
		["orchestrator-reply at DENY (custom)", policyWithReply("DENY")],
		["no rule orchestrator-reply (custom)", policyWithReply("absent")],
		["a file that does not parse (error)", BROKEN_JSON],
	])("with %s it rejects, and writes neither the file nor the change log", async (_name, data) => {
		editByHand(file, data);
		const before = sha(file);
		const source = await openSource();
		await expect(source.setAnswers(true, "engineer")).rejects.toThrow();
		await expect(source.setAnswers(false, "engineer")).rejects.toThrow();
		expect(sha(file)).toBe(before);
		expect(existsSync(`${file}.tmp`)).toBe(false);
		expect(existsSync(`${file}.changes.jsonl`)).toBe(false);
	});
});
