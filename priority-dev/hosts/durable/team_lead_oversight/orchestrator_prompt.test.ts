import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Message, Tool } from "@earendil-works/pi-ai";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { openOrchestrators } from "../orchestrator_registry/orchestrator_records.ts";
import { confirmStartCard } from "../orchestrator_start/confirm_start.ts";
import { webPageState } from "../engineer_channels/web_page_state.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { orchestratorPromptScene } from "../test_support/orchestrator_prompt_scene.ts";
import { fakeRoute, STEERABLE_READ_OUTPUT } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { messageText, SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { context, textsOf, waitUntil } from "../test_support/transcript_reader.ts";
import { startOversightHost } from "./oversight_host.ts";

// Slice 27: the orchestrator starts knowing its role. The instructions that the model receives come from the authored prompt
// priority-dev/agents/orchestrator.md and the reply rules of orchestrator_judgement/orchestrator_instructions.md, at each start of the host.
// No test pins the wording of the prompt.

const JUDGEMENT = join(import.meta.dirname, "..", "orchestrator_judgement");
const PROMPT_FILE = join(import.meta.dirname, "../../..", "agents", "orchestrator.md");
const CHIEF_PART_FILE = join(import.meta.dirname, "../../..", "agents", "chief_part.md");
const RULES_FILE = join(JUDGEMENT, "orchestrator_instructions.md");
/** The tools of a coding harness, and `agents` of the slice 1 host. The host cannot tell these: the orchestrator does not have them. */
const HARNESS_TOOLS = ["agents", "bash", "edit", "grep", "read", "subagent", "write"];

const linesOf = (text: string) => text.split("\n").map((line) => line.trim()).filter((line) => line !== "");
/** A line that only marks where the host puts the reply rules is not text of the prompt. */
const MARKER = /^(<!--.*-->|\{\{.*\}\})$/;

function authoredPrompt(): string {
	expect(existsSync(PROMPT_FILE), "priority-dev/agents/orchestrator.md exists").toBe(true);
	return readFileSync(PROMPT_FILE, "utf8");
}

const unnamedIn = (text: string, names: string[]) => names.filter((name) => !new RegExp(`\\b${name}\\b`).test(text));

describe("the instructions that the orchestrator model receives", () => {
	const scene = orchestratorPromptScene();

	it("hold each line of agents/orchestrator.md and each reply rule", async () => {
		const file = linesOf(authoredPrompt()).filter((line) => !MARKER.test(line));
		expect(file).not.toEqual([]);
		const built = linesOf((await scene.ask("built")).instructions);
		expect([...file, ...linesOf(readFileSync(RULES_FILE, "utf8"))].filter((line) => !built.includes(line)), "lines that the instructions lack").toEqual([]);
	});

	it("hold no line from another source than those files", async () => {
		const sources = [...linesOf(authoredPrompt()), ...linesOf(readFileSync(CHIEF_PART_FILE, "utf8")), ...linesOf(readFileSync(RULES_FILE, "utf8"))];
		const built = linesOf((await scene.ask("sources")).instructions);
		expect(built).not.toEqual([]);
		expect(built.filter((line) => !sources.includes(line)), "lines that no authored file holds").toEqual([]);
	});

	it("do not come from orchestrator_judgement/goal_instructions.md, which is gone", () => {
		expect(existsSync(join(JUDGEMENT, "goal_instructions.md"))).toBe(false);
	});

	it("have four parts in the file (role, goals, process, tools): the reply rules are in the third, and the fourth names each tool of the host", async () => {
		let headings = linesOf(authoredPrompt()).filter((line) => /^#{1,6} /.test(line));
		if (headings[0]?.startsWith("# ")) headings = headings.slice(1);
		expect(headings, "the headings of the four parts, after an optional title").toHaveLength(4);
		expect(new Set(headings.map((heading) => heading.indexOf(" "))).size, "the four parts have one heading level").toBe(1);

		const request = await scene.ask("parts");
		const built = linesOf(request.instructions);
		const starts = headings.map((heading) => built.indexOf(heading));
		expect(starts.every((start, part) => start > (part === 0 ? -1 : starts[part - 1]!)), "the parts are in the instructions, in file order").toBe(true);
		const parts = starts.map((start, part) => built.slice(start + 1, starts[part + 1]));
		expect(parts.map((part) => part.length > 0)).toEqual([true, true, true, true]);
		expect(linesOf(readFileSync(RULES_FILE, "utf8")).filter((line) => !parts[2]!.includes(line)), "reply rules outside the process part").toEqual([]);
		expect(unnamedIn(parts[3]!.join("\n"), request.tools.map((tool) => tool.name)), "tools that the tools part does not name").toEqual([]);
	});

	it("name each tool that the host gives the orchestrator, and agents/orchestrator.md names no other tool", async () => {
		const prompt = authoredPrompt();
		const request = await scene.ask("tools");
		const names = request.tools.map((tool) => tool.name);
		expect(names).toContain("steer_team_lead");
		expect(unnamedIn(request.instructions, names), "tools that the instructions do not name").toEqual([]);

		// A word with an underscore is a tool of the orchestrator, or a parameter of one.
		const parameters = request.tools.flatMap((tool) => ("properties" in tool.parameters && typeof tool.parameters.properties === "object" ? Object.keys(tool.parameters.properties ?? {}) : []));
		const known = [...names, ...parameters];
		const unknown = (prompt.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? []).filter((word) => !known.includes(word));
		const harness = [...prompt.matchAll(/`([a-z]+)`/g)].map((found) => found[1]!).filter((word) => HARNESS_TOOLS.includes(word) && !names.includes(word));
		expect([...unknown, ...harness], "tool names in the prompt that the orchestrator does not have").toEqual([]);
	});
});

describe("a host that opens an existing store", () => {
	const scene = orchestratorPromptScene();

	it("sets the instructions that it is given now", async () => {
		expect((await scene.ask("store", { instructions: "First instructions." })).instructions).toBe("First instructions.");
		expect((await scene.ask("store", { instructions: "Second instructions." })).instructions).toBe("Second instructions.");
	});

	it("sets the instructions of the current files when it is given none", async () => {
		const current = (await scene.ask("new")).instructions;
		expect((await scene.ask("old", { instructions: "Instructions of an earlier version." })).instructions).toBe("Instructions of an earlier version.");
		expect((await scene.ask("old")).instructions).toBe(current);
	});
});

// Attempt 2: E8 prompt/tool-name verification for both roles (chief & co-orchestrator) and across host reopen.

const CO_ORCHESTRATOR_PART_FILE = join(import.meta.dirname, "../../..", "agents", "co_orchestrator_part.md");

describe("chief and co-orchestrator role prompts, tool-name checks, and persistence across reopen", () => {
	let dir = "";
	const openHosts: Awaited<ReturnType<typeof startOversightHost>>[] = [];

	beforeEach(async () => {
		dir = await mkdtemp(join(tmpdir(), "orchestrator-role-prompts-"));
	});

	afterEach(async () => {
		for (const host of openHosts.splice(0)) await host.harness.close(context);
		await rm(dir, { recursive: true, force: true });
	});

	function effectOf(messages: Message[]): { instructions: string; tools: Tool[]; messages: Message[] } {
		let instructions = "";
		const tools = new Map<string, Tool>();
		for (const message of messages) {
			if (message.role !== "system") continue;
			const section = message.sections?.instructions;
			if (section !== undefined) instructions = section ?? "";
			for (const { name } of message.toolsRemoved ?? []) tools.delete(name);
			for (const tool of message.toolsAdded ?? []) tools.set(tool.name, tool);
		}
		return { instructions: instructions.replace(/^<instructions>\n/, "").replace(/\n<\/instructions>$/, ""), tools: [...tools.values()], messages };
	}

	async function openRoleHost(storeFile: string) {
		const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
		const models = createModels();
		models.setProvider(faux.provider);
		const requests: ReturnType<typeof effectOf>[] = [];
		const router: FauxResponseFactory = async ({ messages }) => {
			requests.push(effectOf(messages));
			const last = [...messages].reverse().find((m) => m.role !== "system");
			const text = messageText(last);
			if (last?.role === "user" && text.startsWith("CALL ")) {
				const calls = JSON.parse(text.slice(5)) as { name: string; args: Record<string, unknown> }[];
				return fauxAssistantMessage(calls.map((c) => fauxToolCall(c.name, c.args)), { stopReason: "toolUse" });
			}
			return fauxAssistantMessage(fauxText(`Heard: ${text}`));
		};
		faux.setResponses(Array.from({ length: 40 }, () => router));
		const host = await startOversightHost({
			storeFile,
			model: SCRIPTED_MODEL,
			models,
			route: fakeRoute().route,
			ports: fakeProcessPort({}, structuredClone(STEERABLE_READ_OUTPUT)).port,
			notifier: (await fakeNotifier(storeFile)).notifier,
		});
		openHosts.push(host);
		return { host, requests };
	}

	function checkToolNames(sourceText: string, request: { instructions: string; tools: Tool[] }, roleLabel: string) {
		const names = request.tools.map((tool) => tool.name);
		expect(names, `${roleLabel} must have steer_team_lead`).toContain("steer_team_lead");
		expect(unnamedIn(request.instructions, names), `tools that ${roleLabel} instructions do not name`).toEqual([]);

		const parameters = request.tools.flatMap((tool) => ("properties" in tool.parameters && typeof tool.parameters.properties === "object" ? Object.keys(tool.parameters.properties ?? {}) : []));
		const known = [...names, ...parameters];
		const unknown = (sourceText.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? []).filter((word) => !known.includes(word));
		const harness = [...sourceText.matchAll(/`([a-z]+)`/g)].map((found) => found[1]!).filter((word) => HARNESS_TOOLS.includes(word) && !names.includes(word));
		expect([...unknown, ...harness], `tool names in ${roleLabel} prompt that ${roleLabel} does not have`).toEqual([]);
	}

	it("verifies E8 prompt/tool-name rules for both chief and co-orchestrator roles and preserves built instructions across reopen", async () => {
		expect(existsSync(CHIEF_PART_FILE), "priority-dev/agents/chief_part.md must exist").toBe(true);
		expect(existsSync(CO_ORCHESTRATOR_PART_FILE), "priority-dev/agents/co_orchestrator_part.md must exist").toBe(true);

		const orchestratorMd = authoredPrompt();
		const chiefPart = readFileSync(CHIEF_PART_FILE, "utf8");
		const coPart = readFileSync(CO_ORCHESTRATOR_PART_FILE, "utf8");
		const rules = readFileSync(RULES_FILE, "utf8");

		const storeFile = join(dir, "roles.sqlite");
		const { host, requests } = await openRoleHost(storeFile);

		// Propose and confirm a co-orchestrator via chief.
		await admitHostInput(
			host.harness,
			host.orchestratorId,
			`CALL ${JSON.stringify([{ name: "propose_orchestrator", args: { name: "role-co", goal: "Role check goal", orchestratorModel: SCRIPTED_MODEL, teamLeadModel: SCRIPTED_MODEL } }])}`,
			"propose-role-co",
		);
		await waitUntil(() => textsOf(host.harness, host.orchestratorId, "assistant"), (texts) => texts.some((t) => t.startsWith("Heard:")));
		const state = await webPageState(host, storeFile) as { startCards: Array<{ cardId: string; hash: string }> };
		expect(await confirmStartCard(host, { cardId: state.startCards[0]!.cardId, hash: state.startCards[0]!.hash, decision: "confirm" })).toBe("started");

		const coId = (await openOrchestrators(host.harness, host.orchestratorId)).find((o) => o.name === "role-co")!.id;
		await waitUntil(() => textsOf(host.harness, coId, "assistant"), (texts) => texts.length > 0);

		const chiefReq = requests.find((r) => r.messages.some((m) => messageText(m).includes("propose_orchestrator")))!;
		const coReq = requests.find((r) => r.messages.some((m) => messageText(m).includes("Goal: Role check goal")))!;
		expect(chiefReq).toBeDefined();
		expect(coReq).toBeDefined();

		// Chief role E8 checks
		const chiefAllowedLines = [...linesOf(orchestratorMd).filter((l) => !MARKER.test(l)), ...linesOf(chiefPart), ...linesOf(rules)];
		const chiefBuilt = linesOf(chiefReq.instructions);
		expect(chiefAllowedLines.filter((l) => !chiefBuilt.includes(l))).toEqual([]);
		expect(chiefBuilt.filter((l) => !chiefAllowedLines.includes(l))).toEqual([]);
		expect(chiefReq.tools.map((t) => t.name)).toContain("propose_orchestrator");
		checkToolNames(`${orchestratorMd}\n${chiefPart}`, chiefReq, "chief");

		// Co-orchestrator role E8 checks
		const coAllowedLines = [...linesOf(orchestratorMd).filter((l) => !MARKER.test(l)), ...linesOf(coPart), ...linesOf(rules)];
		const coBuilt = linesOf(coReq.instructions);
		expect(coAllowedLines.filter((l) => !coBuilt.includes(l)), "co-orchestrator instructions missing expected lines").toEqual([]);
		expect(coBuilt.filter((l) => !coAllowedLines.includes(l)), "co-orchestrator instructions hold unexpected lines").toEqual([]);
		expect(coReq.tools.map((t) => t.name)).not.toContain("propose_orchestrator");
		expect(coPart).not.toMatch(/\bpropose_orchestrator\b/);
		checkToolNames(`${orchestratorMd}\n${coPart}`, coReq, "co-orchestrator");

		// Close host and reopen on the same store; verify built instructions & tool sets stay intact for both roles.
		await host.harness.close(context);
		openHosts.pop();

		const reopened = await openRoleHost(storeFile);
		await admitHostInput(reopened.host.harness, reopened.host.orchestratorId, "chief-after-reopen", "chief-reopen-1");
		await admitHostInput(reopened.host.harness, coId, "co-after-reopen", "co-reopen-1");
		await waitUntil(() => textsOf(reopened.host.harness, reopened.host.orchestratorId, "assistant"), (texts) => texts.some((t) => t.includes("chief-after-reopen")));
		await waitUntil(() => textsOf(reopened.host.harness, coId, "assistant"), (texts) => texts.some((t) => t.includes("co-after-reopen")));

		const chiefAfter = reopened.requests.find((r) => r.messages.some((m) => messageText(m).includes("chief-after-reopen")))!;
		const coAfter = reopened.requests.find((r) => r.messages.some((m) => messageText(m).includes("co-after-reopen")))!;
		expect(chiefAfter.instructions).toBe(chiefReq.instructions);
		expect(coAfter.instructions).toBe(coReq.instructions);
		expect(chiefAfter.tools.map((t) => t.name)).toContain("propose_orchestrator");
		expect(coAfter.tools.map((t) => t.name)).not.toContain("propose_orchestrator");
	});
});
