import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Message, Tool } from "@earendil-works/pi-ai";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import { afterEach, beforeEach } from "vitest";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { type OversightHost, startOversightHost } from "../team_lead_oversight/oversight_host.ts";
import { fakeNotifier } from "./attention_modules.ts";
import { fakeRoute, STEERABLE_READ_OUTPUT } from "./oversight_modules.ts";
import { fakeProcessPort } from "./process_port.ts";
import { messageText, SCRIPTED_MODEL } from "./scripted_model.ts";
import { context, textsOf, waitUntil } from "./transcript_reader.ts";

/** What one model request of the orchestrator holds: the `instructions` section in effect, and the tools in effect. */
export type Request = { instructions: string; tools: Tool[] };

/** Replays the system messages of a request as Durable does: a later section or tool change replaces an earlier one. */
function inEffect(messages: Message[]): Request {
	let instructions = "";
	const tools = new Map<string, Tool>();
	for (const message of messages) {
		if (message.role !== "system") continue;
		const section = message.sections?.instructions;
		if (section !== undefined) instructions = section ?? "";
		for (const { name } of message.toolsRemoved ?? []) tools.delete(name);
		for (const tool of message.toolsAdded ?? []) tools.set(tool.name, tool);
	}
	// Durable wraps the section in a tag of its key.
	return { instructions: instructions.replace(/^<instructions>\n/, "").replace(/\n<\/instructions>$/, ""), tools: [...tools.values()] };
}

function recordingModel() {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const requests: Request[] = [];
	const router: FauxResponseFactory = async (request) => {
		requests.push(inEffect(request.messages));
		// The answer names its input, so a reopened store does not show the answer of an earlier host as this one.
		const input = [...request.messages].reverse().find((message) => message.role !== "system");
		return fauxAssistantMessage(fauxText(`Heard: ${messageText(input)}`));
	};
	faux.setResponses(Array.from({ length: 10 }, () => router));
	return { models, requests };
}

/**
 * Real oversight hosts on store files in one temporary folder, with a fake route and machine. Call it in a `describe` or at the top of a test file.
 * `ask` opens the host on the store `name`, sends the orchestrator one input, returns what that model request held, and closes the host.
 */
export function orchestratorPromptScene() {
	let dir = "";
	let inputs = 0;
	const open = new Set<OversightHost>();
	const close = async (host: OversightHost) => {
		open.delete(host);
		await host.harness.close(context);
	};
	beforeEach(async () => {
		dir = await mkdtemp(join(tmpdir(), "orchestrator-prompt-"));
	});
	afterEach(async () => {
		for (const host of [...open]) await close(host);
		await rm(dir, { recursive: true, force: true });
	});
	return {
		async ask(name: string, options: { instructions?: string } = {}): Promise<Request> {
			const storeFile = join(dir, `${name}.sqlite`);
			const model = recordingModel();
			const host = await startOversightHost({
				storeFile,
				model: SCRIPTED_MODEL,
				models: model.models,
				route: fakeRoute().route,
				ports: fakeProcessPort({}, structuredClone(STEERABLE_READ_OUTPUT)).port,
				notifier: (await fakeNotifier(storeFile)).notifier,
				...options,
			});
			open.add(host);
			const id = `prompt-${++inputs}`;
			await admitHostInput(host.harness, host.orchestratorId, id, id);
			await waitUntil(
				() => textsOf(host.harness, host.orchestratorId, "assistant"),
				(texts) => texts.includes(`Heard: ${id}`),
			);
			await close(host);
			const request = model.requests[0];
			if (request === undefined) throw new Error("The orchestrator made no model request");
			return request;
		},
	};
}
