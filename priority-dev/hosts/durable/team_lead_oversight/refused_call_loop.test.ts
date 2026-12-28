// A run of the orchestrator ends after 5 identical refused tool calls in a row, on a real host with a scripted model.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createModels } from "@earendil-works/pi-ai/models";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { readConversations } from "../conversation_view/conversation_entries.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeRoute, STEERABLE_READ_OUTPUT } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { type Call, repeatingCallModel, type RepeatingCallModel, times } from "../test_support/repeating_call_model.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { context, isIdle, textsOf, waitUntil } from "../test_support/transcript_reader.ts";
import { type OversightHost, type OversightHostOptions, startOversightHost } from "./oversight_host.ts";

const unknownLead: Call = { name: "session_transcript", args: { childId: "nobody" } };
const boardHelp: Call = { name: "board", args: { action: "help" } };

let dir: string;
let storeFile: string;
let host: OversightHost;
let model: RepeatingCallModel;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "refused-loop-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	await host.harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

async function open(options: Pick<OversightHostOptions, "gate"> = {}): Promise<void> {
	model = repeatingCallModel();
	const models = createModels();
	models.setProvider(model.faux.provider);
	host = await startOversightHost({
		storeFile,
		model: SCRIPTED_MODEL,
		models,
		route: fakeRoute().route,
		ports: fakeProcessPort({}, structuredClone(STEERABLE_READ_OUTPUT)).port,
		notifier: (await fakeNotifier(storeFile)).notifier,
		...options,
	});
}

const submit = (text: string) => admitHostInput(host.harness, host.orchestratorId, text, text);

/** Wait until the orchestrator made a request after `before` of them and has no run. */
async function settled(before = 0): Promise<number> {
	await waitUntil(
		async () => model.state.requests > before && (await isIdle(host.harness, host.orchestratorId)),
		(done) => done,
	);
	expect(await isIdle(host.harness, host.orchestratorId)).toBe(true);
	return model.state.requests;
}

/** The requests that one input with these calls makes. */
async function requestsOf(calls: Call[], options: Pick<OversightHostOptions, "gate"> = {}): Promise<number> {
	await open(options);
	model.play(calls);
	await submit("go");
	return settled();
}

describe("what ends a run of the orchestrator", () => {
	it.each<[string, Call]>([
		["a call that fails", unknownLead],
		["a call of a tool that does not exist", { name: "missing_tool", args: {} }],
		["a board write that its board tool refuses", { name: "board", args: { action: "post", text: "hello" } }],
	])("5 identical calls: %s", async (_what, call) => {
		expect(await requestsOf(times(12, call))).toBe(5);
		expect((await textsOf(host.harness, host.orchestratorId, "assistant")).join("")).not.toContain("Script done");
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
	])("%s", async (_what, calls) => {
		expect(await requestsOf(calls)).toBe(calls.length + 1);
	});
});

describe("the orchestrator after its run ended", () => {
	it("shows the engineer a note that names the refused tool", async () => {
		await requestsOf(times(12, unknownLead));
		// What the page shows of the orchestrator.
		const shown = (await readConversations(host, storeFile)).entries.get(host.orchestratorId) ?? [];
		const lastResult = shown.findLastIndex((entry) => entry.kind === "tool-result");
		const note = shown.slice(lastResult + 1).filter((entry) => entry.text.includes("session_transcript"));
		expect(note.map((entry) => entry.kind)).not.toEqual([]);
	});

	it("takes the next input, and counts its refused calls from zero", async () => {
		await requestsOf(times(12, unknownLead));
		model.play([unknownLead, boardHelp]);
		await submit("go again");
		expect(await settled(5)).toBe(5 + 3);
	});

	it("answers an input that arrived while the calls repeated", async () => {
		await open();
		model.play(times(12, unknownLead));
		model.state.onRequest = async (request) => {
			if (request === 3) await submit("later, from the engineer");
		};
		await submit("go");
		await waitUntil(
			() => textsOf(host.harness, host.orchestratorId, "assistant"),
			(texts) => texts.includes("Heard: later, from the engineer"),
		);
		expect(await settled()).toBe(6);
		expect(await textsOf(host.harness, host.orchestratorId, "assistant")).toContain("Heard: later, from the engineer");
	});
});
