// The extension of a team lead, loaded from the agent folder of a lead by the real loader and runner of Pi, in one mode.
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { discoverAndLoadExtensions, type ExtensionMode, ExtensionRunner, type ToolDefinition } from "@earendil-works/pi-coding-agent";
import { vi } from "vitest";
import { buildSystemPrompt, type NormalizedBuildSystemPromptOptions } from "../../../node_modules/@earendil-works/pi-coding-agent/dist/core/system-prompt.js";
import type { LeadStart } from "../coding_harness/coding_harness.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";

export const EXTENSION_NAME = "priority-board.ts";

export type LeadFolder = { root: string; agentDir: string; remove(): Promise<void> };
export type LeadRun = { options: NormalizedBuildSystemPromptOptions; rendered: string; messages: unknown[] };
export type LeadSession = {
	cwd: string;
	errors: string[];
	tools(): ToolDefinition[];
	/** One run of the agent: the prompt options after the handlers, the text they render, and the messages they add. */
	run(): Promise<LeadRun>;
	close(): Promise<void>;
};

export const leadStart = (agentDir: string, rolePrompt: string): LeadStart =>
	({ sessionFile: join(agentDir, "lead.jsonl"), agentDir, model: "", extraArgs: [], sandboxed: false, board: true, rolePrompt }) as LeadStart;

/** The name of the role prompt file that the adapter returns beside the extension, or a text that no file has. */
export const roleFileName = (): string =>
	piHarness
		.leadCommand(leadStart("/agents/lead", "role"))
		.files.map((file) => basename(file.path))
		.find((name) => name !== EXTENSION_NAME) ?? "no-role-prompt-file";

/** A new agent folder with the files that the adapter gives for a lead whose role prompt is `rolePrompt`. */
export async function writtenLeadFolder(rolePrompt: string): Promise<LeadFolder> {
	const root = await mkdtemp(join(tmpdir(), "lead-role-"));
	const agentDir = join(root, "agent");
	for (const file of piHarness.leadCommand(leadStart(agentDir, rolePrompt)).files) {
		await mkdir(dirname(file.path), { recursive: true });
		await writeFile(file.path, file.text);
	}
	return { root, agentDir, remove: () => rm(root, { recursive: true, force: true }) };
}

/** The base prompt options of one run, as Pi hands them to `before_agent_start`. */
export const baseOptions = (cwd: string) => ({ cwd, selectedTools: ["read"], appendSystemPrompt: "Text of the user.", sections: { kept: "Section of another extension." } });

/**
 * Load the extension of the agent folder and start a session in `mode`. A sandboxed lead uses its agent folder as the machine's
 * (Pi finds the extension there); a lead with no sandbox has the machine's own, and `-e` names the file.
 */
export async function openLeadExtension(agentDir: string, mode: ExtensionMode, machineAgentDir: string = agentDir): Promise<LeadSession> {
	const cwd = await mkdtemp(join(tmpdir(), "lead-work-"));
	await mkdir(machineAgentDir, { recursive: true });
	vi.stubEnv("PI_CODING_AGENT_DIR", machineAgentDir);
	const configured = machineAgentDir === agentDir ? [] : [join(agentDir, "extensions", EXTENSION_NAME)];
	const loaded = await discoverAndLoadExtensions(configured, cwd, machineAgentDir);
	const runner = new ExtensionRunner(loaded.extensions, loaded.runtime, cwd, {} as never, {} as never);
	const errors: string[] = loaded.errors.map((error) => error.error);
	runner.onError((error) => errors.push(error.error));
	runner.setUIContext(undefined, mode);
	await runner.emit({ type: "session_start", reason: "startup" });
	return {
		cwd,
		errors,
		tools: () => runner.getAllRegisteredTools().map((tool) => tool.definition),
		async run() {
			const result = await runner.emitBeforeAgentStart({ messageType: "user", prompt: "Fix the reader" }, baseOptions(cwd));
			return { options: result.systemPromptOptions, rendered: buildSystemPrompt(result.systemPromptOptions), messages: result.messages };
		},
		close: () => rm(cwd, { recursive: true, force: true }),
	};
}
