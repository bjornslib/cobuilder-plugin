// A real Pi session of a team lead with the real pi-subagents package: the real loader finds both in the agent folder of the lead, so each
// sub agent session loads what pi-subagents gives it. One scripted model answers the lead and every sub agent, each by its own script.
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createAgentSession, createEventBus, DefaultResourceLoader, type EventBus, type ExtensionAPI, type ExtensionContext, ModelRuntime, SessionManager, SettingsManager } from "@earendil-works/pi-coding-agent";
import { fauxAssistantMessage, fauxProvider, type FauxResponseFactory, fauxText, fauxToolCall } from "@earendil-works/pi-ai/providers/faux";
import { vi } from "vitest";
import { type Call, times } from "./repeating_call_model.ts";
import { messageText } from "./scripted_model.ts";
import { writtenLeadFolder } from "./team_lead_extension_scene.ts";

export const PI_SUBAGENTS = process.env.PI_SUBAGENTS_DIR ?? join(homedir(), ".pi", "agent", "npm", "node_modules", "@tintinweb", "pi-subagents");

/** The markers that start the task of the lead, of its sub agent, and of the sub agent of that one. */
export const LEAD = "[lead]";
export const SUB = "[sub]";
export const NESTED = "[nested]";

/** A sub agent with the board extension ends at the 5th of these calls. One without it makes all of them, and then answers: 13 requests. */
export const LOOP = times(12, { name: "read", args: { path: "/no/such/file" } });

export const agentCall = (args: Record<string, unknown> = {}, task = SUB): Call => ({
	name: "Agent",
	args: { prompt: `${task} read it`, description: "read it", subagent_type: "general-purpose", run_in_background: false, ...args },
});

export type ToolOutcome = { tool: string; isError: boolean; text: string };

/** What pi-subagents puts in the process for another extension to start a sub agent with. */
export type SubAgentRegistry = { spawn(pi: unknown, ctx: unknown, type: string, prompt: string, options: Record<string, unknown>): string };

type SystemMessage = { role: string; sections?: Record<string, string>; toolsAdded?: { name: string }[] };

/** One request of a session: the model that it ran on, its system prompt without the section that names the model, and the names of its tools. */
export type SeenRequest = { model: string; system: string; tools: string[] };

export type SubAgentScene = {
	/** The requests of the session of this task, in order. */
	seen(marker: string): SeenRequest[];
	/** The agent folder and the work folder of the lead. */
	folders: { agentDir: string; cwd: string };
	errors: string[];
	eventBus: EventBus;
	other: { pi?: ExtensionAPI; ctx?: ExtensionContext };
	/** The data of the next event of one of `channels` on the event bus of the lead. */
	next(...channels: string[]): Promise<unknown>;
	script(marker: string, calls: Call[]): void;
	/** How many requests the session of this task made. 0: it did not start. */
	requests(marker: string): number;
	/** One turn of the lead, with the calls that its model makes. */
	lead(calls: Call[]): Promise<void>;
	results(): ToolOutcome[];
	/** A file below the agent folder (`agent/…`) or the work folder (`work/…`) of the lead. Gives its path. */
	write(file: string, text: string): Promise<string>;
	/** `/reload`: pi-subagents starts over, and a resume of an earlier sub agent reopens its saved session. */
	reload(): Promise<void>;
	close(): Promise<void>;
};

/** The models of the scene: the lead runs on `scripted`. */
const MODELS = [{ id: "scripted" }, { id: "sub" }, { id: "other" }];

/** `agentDir`: an agent folder that a launch wrote for the lead. The caller removes it. Omitted: the scene writes and removes its own. */
export async function openSubAgentScene(o: { agentDir?: string } = {}): Promise<SubAgentScene> {
	if (!existsSync(PI_SUBAGENTS)) throw new Error(`these tests need pi-subagents 0.27.0: ${PI_SUBAGENTS} does not exist (set PI_SUBAGENTS_DIR)`);
	const folder = o.agentDir === undefined ? await writtenLeadFolder("You are a team lead.") : { agentDir: o.agentDir, remove: async () => {} };
	const { agentDir } = folder;
	const cwd = await mkdtemp(join(tmpdir(), "lead-sub-"));
	await writeFile(join(agentDir, "settings.json"), JSON.stringify({ packages: [PI_SUBAGENTS] }));
	vi.stubEnv("PI_CODING_AGENT_DIR", agentDir);

	const scripts = new Map<string, Call[]>();
	const requests = new Map<string, number>();
	const seen = new Map<string, SeenRequest[]>();
	const faux = fauxProvider({ provider: "faux", models: MODELS });
	const router: FauxResponseFactory = async (context, _options, _state, model) => {
		const task = messageText(context.messages.find((message) => message.role === "user") as never);
		const marker = [LEAD, SUB, NESTED].find((each) => task.includes(each)) ?? task;
		requests.set(marker, (requests.get(marker) ?? 0) + 1);
		// Pi hands the prompt as sections and the tools as `toolsAdded` of the system messages.
		const prompt = (context.messages as unknown as SystemMessage[]).filter((message) => message.role === "system");
		const system = prompt.flatMap((message) => Object.entries(message.sections ?? {}).filter(([name]) => name !== "model").map(([name, text]) => `${name}: ${text}`)).join("\n\n");
		const tools = prompt.flatMap((message) => (message.toolsAdded ?? []).map((tool) => tool.name)).toSorted();
		seen.set(marker, [...(seen.get(marker) ?? []), { model: model.id, system, tools }]);
		const next = scripts.get(marker)?.shift();
		if (next === undefined) return fauxAssistantMessage(fauxText("Done"));
		return fauxAssistantMessage([fauxToolCall(next.name, next.args)], { stopReason: "toolUse" });
	};
	faux.setResponses(Array.from({ length: 200 }, () => router));

	const eventBus = createEventBus();
	// What another extension holds, to start a sub agent with no `Agent` call.
	const other: { pi?: ExtensionAPI; ctx?: ExtensionContext } = {};
	const settingsManager = SettingsManager.create(cwd, agentDir);
	const resourceLoader = new DefaultResourceLoader({
		cwd,
		agentDir,
		settingsManager,
		eventBus,
		extensionFactories: [
			(pi) => {
				other.pi = pi;
				pi.on("session_start", (_event, ctx) => void (other.ctx = ctx));
			},
		],
		noSkills: true,
		noPromptTemplates: true,
		noThemes: true,
		noContextFiles: true,
	});
	// pi-subagents and the board extension read the agent type files of the process folder.
	const processFolder = vi.spyOn(process, "cwd").mockReturnValue(cwd);
	await resourceLoader.reload();
	const modelRuntime = await ModelRuntime.create({ authPath: join(cwd, "auth.json"), modelsPath: null });
	modelRuntime.registerNativeProvider(faux.provider as never);
	// The runtime marks the models of a new provider available in the background. A sub agent type that names one before that runs on the model of the lead.
	await modelRuntime.refresh({ allowNetwork: false });
	const { session, extensionsResult } = await createAgentSession({
		cwd,
		agentDir,
		modelRuntime,
		model: faux.getModel() as never,
		resourceLoader,
		settingsManager,
		sessionManager: SessionManager.create(cwd, join(cwd, "sessions")),
	});
	const errors: string[] = extensionsResult.errors.map((error) => error.error);
	await session.bindExtensions({ mode: "rpc", onError: (error) => errors.push(error.error) });

	return {
		seen: (marker) => seen.get(marker) ?? [],
		folders: { agentDir, cwd },
		errors,
		eventBus,
		other,
		next(...channels) {
			const { promise, resolve } = Promise.withResolvers<unknown>();
			const stops = channels.map((channel) =>
				eventBus.on(channel, (data) => {
					for (const stop of stops) stop();
					resolve(data);
				}),
			);
			return promise;
		},
		script: (marker, calls) => void scripts.set(marker, [...calls]),
		requests: (marker) => requests.get(marker) ?? 0,
		async lead(calls) {
			scripts.set(LEAD, [...calls]);
			await session.prompt(`${LEAD} fix the reader`);
		},
		results: () =>
			session.messages.flatMap((message) =>
				message.role === "toolResult"
					? [{ tool: message.toolName, isError: message.isError, text: message.content.map((block) => (block.type === "text" ? block.text : "")).join("") }]
					: [],
			),
		async write(file, text) {
			const [top, ...rest] = file.split("/");
			const path = join(top === "agent" ? agentDir : cwd, ...rest);
			await mkdir(dirname(path), { recursive: true });
			await writeFile(path, text);
			return path;
		},
		reload: () => session.reload(),
		async close() {
			await session.extensionRunner.emit({ type: "session_shutdown", reason: "quit" });
			session.dispose();
			processFolder.mockRestore();
			await rm(cwd, { recursive: true, force: true });
			await folder.remove();
		},
	};
}

export const agentFile = (frontmatter: string) => `---\ndescription: d\n${frontmatter}\n---\nDo the work.\n`;
