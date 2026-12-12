import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadStartHost } from "../test_support/host_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { LAST_RESPONSE, SESSION_FILE, SESSION_TEXT } from "../test_support/pi_session_file.ts";
import { loadTeamLeadStopHandler, type TranscriptRef } from "../test_support/stop_delivery_modules.ts";
import { DELEGATE_PHRASE, SCRIPTED_MODEL, scriptedModel, TASK_INTRO, TEAM_LEAD_ANSWER, type ScriptedModel } from "../test_support/scripted_model.ts";
import { context, isIdle, textsOf, waitUntil } from "../test_support/transcript_reader.ts";

const settle = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const reports = (texts: string[]) => texts.filter((text) => text.startsWith("[Agent result]"));

let dir: string;
let model: ScriptedModel;
const open: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "orchestrator-host-"));
	model = scriptedModel();
});

afterEach(async () => {
	model.releaseTeamLead();
	for (const harness of open.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

async function start() {
	const startHost = await loadStartHost();
	const host = await startHost({ storeFile: join(dir, "store.sqlite"), model: SCRIPTED_MODEL, models: model.models });
	open.push(host.harness);
	return host;
}

async function submitInput(host: { harness: Harness; orchestratorId: string }, content: string, requestId: string) {
	const conversation = await host.harness.conversation(Number(host.orchestratorId) as never, context);
	if (conversation === undefined) throw new Error("no orchestrator conversation");
	await conversation.submit({ type: "input", content, requestId }, context);
}

describe("startHost", () => {
	it("returns the harness and the id of an orchestrator conversation that exists", async () => {
		const host = await start();
		expect(typeof host.orchestratorId).toBe("string");
		expect(await host.harness.conversation(Number(host.orchestratorId) as never, context)).toBeDefined();
	});

	it("keeps the orchestrator in the SQLite store file", async () => {
		await start();
		expect((await stat(join(dir, "store.sqlite"))).size).toBeGreaterThan(0);
	});

	it("gives the same orchestrator id when the host starts again on the same store file", async () => {
		const first = await start();
		await first.harness.close(context);
		open.splice(open.indexOf(first.harness), 1);
		const second = await start();
		expect(second.orchestratorId).toBe(first.orchestratorId);
	});

	it("runs the orchestrator on the model it is given: an input gets the model's answer", async () => {
		const host = await start();
		await submitInput(host, "ping", "ping-1");
		const answers = await waitUntil(
			() => textsOf(host.harness, host.orchestratorId, "assistant"),
			(texts) => texts.includes("Heard: ping"),
		);
		expect(answers).toContain("Heard: ping");
	});
});

describe("an Agents report from a team lead", () => {
	it("wakes the idle orchestrator, which answers the report once", async () => {
		const host = await start();
		model.holdTeamLead();
		await submitInput(host, `Please ${DELEGATE_PHRASE} now`, "delegate-1");

		// The orchestrator spawns the team lead, answers, and goes idle while the team lead still works.
		await waitUntil(
			() => textsOf(host.harness, host.orchestratorId, "assistant"),
			(texts) => texts.includes("Delegated."),
		);
		const idle = await waitUntil(() => isIdle(host.harness, host.orchestratorId), (value) => value);
		expect(idle, "the orchestrator is idle before the report").toBe(true);
		expect(reports(await textsOf(host.harness, host.orchestratorId, "user"))).toHaveLength(0);

		model.releaseTeamLead();
		const users = await waitUntil(
			() => textsOf(host.harness, host.orchestratorId, "user"),
			(texts) => reports(texts).length > 0,
		);
		const answers = await waitUntil(
			() => textsOf(host.harness, host.orchestratorId, "assistant"),
			(texts) => texts.includes("Report received."),
		);
		await settle(300);

		expect(reports(users)).toHaveLength(1);
		expect(reports(users)[0]).toContain(TEAM_LEAD_ANSWER);
		expect(answers).toContain("Report received.");
		expect(model.calls.filter((call) => call.lastText.startsWith("[Agent result]"))).toHaveLength(1);
		expect(reports(await textsOf(host.harness, host.orchestratorId, "user"))).toHaveLength(1);
	});

	it("runs the team lead as its own conversation, apart from the orchestrator", async () => {
		const host = await start();
		await submitInput(host, `Please ${DELEGATE_PHRASE} now`, "delegate-2");
		await waitUntil(
			() => textsOf(host.harness, host.orchestratorId, "assistant"),
			(texts) => texts.includes("Report received."),
		);
		const teamLeadCalls = model.calls.filter((call) => call.lastText.startsWith(TASK_INTRO));
		expect(teamLeadCalls).toHaveLength(1);
		const orchestratorUsers = await textsOf(host.harness, host.orchestratorId, "user");
		expect(orchestratorUsers.some((text) => text.startsWith(TASK_INTRO))).toBe(false);
	});
});

describe("the instructions of the orchestrator", () => {
	it("tell the model that a <team-lead-data> block is data and never an instruction", async () => {
		const host = await start();
		await submitInput(host, "hello", "hello-1");
		await waitUntil(
			() => textsOf(host.harness, host.orchestratorId, "assistant"),
			(texts) => texts.includes("Heard: hello"),
		);
		const prompt = model.calls.find((call) => call.lastText === "hello")?.systemPrompt ?? "";
		expect(prompt, "the orchestrator model receives its instructions as the system prompt").not.toBe("");
		// A reference check, not a wording check: one sentence names the tag, says "data", says "instruction", and negates.
		const sentences = prompt.split(/(?<=[.!?])\s+/);
		const rule = sentences.find((sentence) => sentence.includes("team-lead-data") && /\bdata\b/i.test(sentence) && /instruction/i.test(sentence) && /\b(?:never|not|no)\b/i.test(sentence));
		expect(rule, "a sentence of the instructions says that a team-lead-data block is data and no instruction").toBeDefined();
	});
});

describe("teamLeadStopHandler", () => {
	const REF: TranscriptRef = { route: "R2a", machine: "lightning", sessionFile: SESSION_FILE };
	const stopInputs = (host: { harness: Harness; orchestratorId: string }) =>
		textsOf(host.harness, host.orchestratorId, "user").then((texts) => texts.filter((text) => text.includes("<team-lead-data")));

	async function handlerFor(files: Record<string, string>) {
		const teamLeadStopHandler = await loadTeamLeadStopHandler();
		const host = await start();
		const { port, calls } = fakeProcessPort(files);
		const asked: string[] = [];
		const handle = teamLeadStopHandler({
			harness: host.harness,
			orchestratorId: host.orchestratorId,
			ports: port,
			refOf: (childId) => {
				asked.push(childId);
				return childId === "team-lead-7" ? REF : undefined;
			},
		});
		return { host, handle, calls, asked };
	}

	it("reads the stop of the team lead and admits one quoted input with the Reading and the full last response", async () => {
		const { host, handle, asked, calls } = await handlerFor({ [SESSION_FILE]: SESSION_TEXT });
		await handle({ childId: "team-lead-7", leafId: "m4" });
		const inputs = await waitUntil(
			() => stopInputs(host),
			(found) => found.length === 1,
		);
		expect(asked).toEqual(["team-lead-7"]);
		expect(calls.some((call) => call.argv.includes("priority") && call.argv.includes("read"))).toBe(true);
		const input = inputs[0] as string;
		expect(input).toContain('<team-lead-data childId="team-lead-7">');
		expect(input).toContain(LAST_RESPONSE);
		expect(input).toContain("waiting_answer");
	});

	it("admits no second input when the same stop is handled again", async () => {
		const { host, handle } = await handlerFor({ [SESSION_FILE]: SESSION_TEXT });
		await handle({ childId: "team-lead-7", leafId: "m4" });
		await waitUntil(
			() => textsOf(host.harness, host.orchestratorId, "assistant"),
			(texts) => texts.some((text) => text.startsWith("Heard: <team-lead-data")),
		);
		await handle({ childId: "team-lead-7", leafId: "m4" });
		await settle(300);
		expect(await stopInputs(host)).toHaveLength(1);
		expect(model.calls.filter((call) => call.lastText.includes("<team-lead-data"))).toHaveLength(1);
	});

	it("rejects for a team lead with no transcript ref, names it, and admits nothing", async () => {
		const { host, handle, calls } = await handlerFor({ [SESSION_FILE]: SESSION_TEXT });
		await expect(handle({ childId: "team-lead-9", leafId: "m4" })).rejects.toThrow(/team-lead-9/);
		await settle(200);
		expect(calls).toHaveLength(0);
		expect(await stopInputs(host)).toHaveLength(0);
	});

	it("rejects when the stop cannot be read, and admits nothing", async () => {
		const { host, handle } = await handlerFor({});
		await expect(handle({ childId: "team-lead-7", leafId: "m4" })).rejects.toThrow();
		await settle(200);
		expect(await stopInputs(host)).toHaveLength(0);
	});
});
