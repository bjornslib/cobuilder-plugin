// A run of the orchestrator ends after 5 identical refused tool calls in a row, on a real host with a scripted model.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readConversations } from "../conversation_view/conversation_entries.ts";
import { type LoopHost, type LoopOptions, openLoopHost } from "../test_support/orchestrator_loop_scene.ts";
import { toolResultTexts } from "../test_support/oversight_modules.ts";
import { CORE_POLICY_FILE, editByHand, loadOpenPolicySource, policyWithReply } from "../test_support/policy_source_modules.ts";
import { type Call, times } from "../test_support/repeating_call_model.ts";
import { textsOf, waitUntil } from "../test_support/transcript_reader.ts";

const unknownLead: Call = { name: "session_transcript", args: { childId: "nobody" } };
const boardHelp: Call = { name: "board", args: { action: "help" } };

let dir: string;
let storeFile: string;
let scene: LoopHost;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "refused-loop-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	await scene.close();
	await rm(dir, { recursive: true, force: true });
});

const open = async (options: LoopOptions = {}) => (scene = await openLoopHost(storeFile, options));

const assistantTexts = () => textsOf(scene.host.harness, scene.host.orchestratorId, "assistant");

/** The requests that one input with these calls makes. */
async function requestsOf(calls: Call[], options: LoopOptions = {}): Promise<number> {
	await open(options);
	scene.model.play(calls);
	await scene.submit("go");
	return scene.settled();
}

describe("what ends a run of the orchestrator", () => {
	it.each<[string, Call]>([
		["a call that fails", unknownLead],
		["a call of a tool that does not exist", { name: "missing_tool", args: {} }],
		["a board write that its board tool refuses", { name: "board", args: { action: "post", text: "hello" } }],
	])("5 identical calls: %s", async (_what, call) => {
		expect(await requestsOf(times(12, call))).toBe(5);
		expect((await assistantTexts()).join("")).not.toContain("Script done");
	});

	it("5 calls with the same arguments in another key order", async () => {
		const one: Call = { name: "session_transcript", args: { childId: "nobody", from: 1 } };
		const other: Call = { name: "session_transcript", args: { from: 1, childId: "nobody" } };
		expect(await requestsOf([one, other, one, other, one, ...times(7, one)])).toBe(5);
	});

	it("5 identical steers that the gate blocks, which the tool answers with no error", async () => {
		const steer: Call = { name: "steer_team_lead", args: { childId: "nobody", text: "Go on.", followsD1: true } };
		const deny = () => ({ verdict: "DENY" as const, ruleId: "test-deny", actionHash: "action-1", readingHash: "reading-1" });
		expect(await requestsOf(times(12, steer), { gate: deny })).toBe(5);
	});
});

describe("what lets a run of the orchestrator go on", () => {
	it.each<[string, Call[]]>([
		["4 refused calls, a successful other call, and 4 more", [...times(4, unknownLead), boardHelp, ...times(4, unknownLead)]],
		["refused calls with other arguments each time", Array.from({ length: 8 }, (_, at) => ({ name: "session_transcript", args: { childId: `nobody-${at}` } }))],
		["identical successful calls", times(8, boardHelp)],
		["the same arguments to two tools in turn", times(4, unknownLead).flatMap((call) => [call, { name: "restart_team_lead", args: call.args }])],
	])("%s", async (_what, calls) => {
		expect(await requestsOf(calls)).toBe(calls.length + 1);
	});
});

// The rule orchestrator-reply decides a board post. Neither refusal is an error of the tool.
describe("a board post that the gate refuses", () => {
	const post: Call = { name: "board_post", args: { action: "post", channel_name: "findings", text: "Use the new parser." } };

	async function policyOf(verdict: string) {
		const file = `${storeFile}.policy.json`;
		editByHand(file, policyWithReply(verdict));
		return (await loadOpenPolicySource())({ file, defaultFile: CORE_POLICY_FILE, now: () => 1_700_000_000_000, log: () => {} });
	}

	it.each([["DENY"], ["ASK"]])("5 identical posts under %s end the run", async (verdict) => {
		expect(await requestsOf(times(12, post), { policy: await policyOf(verdict) })).toBe(5);
		const results = await toolResultTexts(scene.host.harness, scene.host.orchestratorId);
		expect(results).toHaveLength(5);
		for (const result of results) expect(result).toContain("orchestrator-reply");
	});

	it.each([["DENY"], ["ASK"]])("4 identical posts under %s do not end the run", async (verdict) => {
		expect(await requestsOf(times(4, post), { policy: await policyOf(verdict) })).toBe(5);
		expect((await assistantTexts()).join("")).toContain("Script done");
	});
});

describe("the orchestrator after its run ended", () => {
	it("shows the engineer a note that names the refused tool", async () => {
		await requestsOf(times(12, unknownLead));
		// What the page shows of the orchestrator.
		const shown = (await readConversations(scene.host, storeFile)).entries.get(scene.host.orchestratorId) ?? [];
		const lastResult = shown.findLastIndex((entry) => entry.kind === "tool-result");
		const note = shown.slice(lastResult + 1).filter((entry) => entry.text.includes("session_transcript"));
		expect(note.map((entry) => entry.kind)).not.toEqual([]);
	});

	it("takes the next input, and counts its refused calls from zero", async () => {
		await requestsOf(times(12, unknownLead));
		scene.model.play([unknownLead, boardHelp]);
		await scene.submit("go again");
		expect(await scene.settled(5)).toBe(5 + 3);
	});

	it("answers an input that arrived while the calls repeated", async () => {
		await open();
		scene.model.play(times(12, unknownLead));
		scene.model.state.onRequest = async (request) => {
			if (request === 3) await scene.submit("later, from the engineer");
		};
		await scene.submit("go");
		await waitUntil(assistantTexts, (texts) => texts.includes("Heard: later, from the engineer"));
		expect(await scene.settled()).toBe(6);
		expect(await assistantTexts()).toContain("Heard: later, from the engineer");
	});
});
