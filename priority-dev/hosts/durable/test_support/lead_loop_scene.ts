// A real Pi agent session of a team lead: the real loader finds the extension in the agent folder of the lead, and a scripted model makes the calls.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAgentSession, DefaultResourceLoader, type ExtensionMode, ModelRuntime, SessionManager, SettingsManager, type ToolDefinition } from "@earendil-works/pi-coding-agent";
import { vi } from "vitest";
import { type Call, repeatingCallModel } from "./repeating_call_model.ts";
import { messageText } from "./scripted_model.ts";

const said = (text: string) => ({ content: [{ type: "text" as const, text }], details: {} });

function tool(name: string, execute: () => Promise<ReturnType<typeof said>>, required: string[] = []): ToolDefinition {
	const parameters = { type: "object", required, properties: { a: { type: "string" }, b: { type: "string" }, inherit_context: { type: "boolean" }, n: { type: "number" } } };
	return { name, label: name, description: name, parameters, execute } as unknown as ToolDefinition;
}

/** The tools of the machine: one that always fails, one with a number parameter that always fails, one that works, one that works on its 5th run only, one that needs `a`, and the sub agent tool. */
function machineTools(): ToolDefinition[] {
	let flakyRuns = 0;
	const fail = async (): Promise<never> => {
		throw new Error("no such path");
	};
	return [
		tool("probe", fail),
		tool("other_probe", fail),
		tool("measure", fail),
		tool("echo", async () => said("echoed")),
		tool("flaky", async () => (++flakyRuns === 5 ? said("worked") : fail())),
		tool("strict", async () => said("ran"), ["a"]),
		tool("Agent", async () => said("started")),
	];
}

/** The host answers each board call of the lead with a refusal. */
const refusingHost = { editor: async () => JSON.stringify({ v: 1, ok: false, reason: "the channel does not exist" }) };

export type LeadLoop = {
	errors: string[];
	/** One prompt of the lead, with the calls that the model makes in it. Resolves when the turn has ended. */
	prompt(text: string, calls: Call[]): Promise<void>;
	/** An input that arrives during a turn, as the host sends it to a running lead. */
	queue(text: string, behavior: "steer" | "followUp"): Promise<void>;
	/** Replace what is left of the calls of the model. */
	play(calls: Call[]): void;
	/** `run` runs before the model answers each request, with its number and the text of the newest message. */
	onRequest(run: (request: number, newest: string) => Promise<void>): void;
	idle(): boolean;
	/** How many requests reached the model so far. */
	requests(): number;
	/** The text of each user input that the session gave to the model, in order. */
	userTexts(): string[];
	/** The tool results of the session, in order. */
	results(): { tool: string; isError: boolean }[];
	close(): Promise<void>;
};

export async function openLeadLoop(agentDir: string, mode: ExtensionMode): Promise<LeadLoop> {
	const cwd = await mkdtemp(join(tmpdir(), "lead-loop-"));
	vi.stubEnv("PI_CODING_AGENT_DIR", agentDir);
	const model = repeatingCallModel();
	const settingsManager = SettingsManager.inMemory();
	const resourceLoader = new DefaultResourceLoader({ cwd, agentDir, settingsManager, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true });
	await resourceLoader.reload();
	const modelRuntime = await ModelRuntime.create({ authPath: join(cwd, "auth.json"), modelsPath: null });
	modelRuntime.registerNativeProvider(model.faux.provider as never);
	const { session, extensionsResult } = await createAgentSession({
		cwd,
		agentDir,
		modelRuntime,
		model: model.faux.getModel() as never,
		resourceLoader,
		settingsManager,
		sessionManager: SessionManager.inMemory(cwd),
		noTools: "builtin",
		customTools: machineTools(),
	});
	const errors: string[] = extensionsResult.errors.map((error) => error.error);
	await session.bindExtensions({ mode, ...(mode === "rpc" ? { uiContext: refusingHost as never } : {}), onError: (error) => errors.push(error.error) });
	return {
		errors,
		async prompt(text, calls) {
			model.play(calls);
			await session.prompt(text);
		},
		queue: (text, behavior) => session.prompt(text, { streamingBehavior: behavior }),
		play: (calls) => model.play(calls),
		onRequest(run) {
			model.state.onRequest = run;
		},
		idle: () => session.isIdle,
		requests: () => model.state.requests,
		userTexts: () => session.messages.flatMap((message) => (message.role === "user" ? [messageText(message as never)] : [])),
		results: () => session.messages.flatMap((message) => (message.role === "toolResult" ? [{ tool: message.toolName, isError: message.isError }] : [])),
		async close() {
			session.dispose();
			await rm(cwd, { recursive: true, force: true });
		},
	};
}
