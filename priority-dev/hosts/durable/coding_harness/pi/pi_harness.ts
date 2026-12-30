// The Pi coding harness: the one place that knows the argv, the RPC events, and the session file of Pi.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { posix } from "node:path";
import { modelRef, openRouterIgnore } from "../../conversation_host/orchestrator_model.ts";
import type { BoardArgs, BridgeResult } from "../../team_lead_board/team_lead_board_contract.ts";
import type { CodingHarnessAdapter, HarnessCommand, LeadSignal, LeadStart } from "../coding_harness.ts";
import { piSession } from "./pi_session.ts";
import { subAgentFiles } from "./sub_agents/sub_agent_files.ts";

/** The only tools of the inspector session. None of them writes a file or runs a command. */
export const INSPECTION_TOOLS = ["read", "grep", "find", "ls"];

const PREAMBLE =
	"You are a read-only inspector of a workspace. Use only your tools to look at the files in the current folder. " +
	"Do not change any file. Answer the question below in a few short sentences, and name the files that you read.\n\nQuestion: ";

/** The Pi extension that gives a team lead its `board` tool and its role. The launch writes this text into the agent folder of the lead. */
const BOARD_EXTENSION = readFileSync(new URL("../../../../team_lead_extension/priority-board.ts", import.meta.url), "utf8");

/**
 * A Pi extension that sets `openRouterRouting` on each OpenRouter request of a session, compaction included. With an empty list it does
 * nothing, and it still replaces the file of an earlier start in an agent folder.
 */
function routingExtension(ignore: string[]): string {
	if (ignore.length === 0) return "export default () => {};\n";
	return `import { streamSimple } from "@earendil-works/pi-ai/compat";
export default (pi) => pi.registerProvider("openrouter", {
	api: "openai-completions",
	streamSimple: (model, context, options) => streamSimple({ ...model, compat: { ...model.compat, openRouterRouting: ${JSON.stringify({ ignore })} } }, context, options),
});
`;
}

// Writes the extension $2 to a file named by its hash $1, then becomes the program $3 with it. The rename keeps a second run from reading half a file.
const WITH_EXTENSION = 'file=/tmp/priority-openrouter-$1.ts; printf %s "$2" > "$file.$$" && mv -f "$file.$$" "$file" || exit 1; program=$3; shift 3; exec "$program" -e "$file" "$@"';

const jsonLine = (value: object) => `${JSON.stringify(value)}\n`;

type PiEvent = {
	type?: unknown;
	command?: unknown;
	success?: unknown;
	data?: { disposition?: unknown; cost?: unknown; contextUsage?: { percent?: unknown; contextWindow?: unknown } };
	method?: unknown;
	id?: unknown;
	title?: unknown;
	prefill?: unknown;
};

/** The board arguments of a `BridgeRequest`, or undefined when the text is not one. */
function argsOf(prefill: unknown): BoardArgs | undefined {
	if (typeof prefill !== "string") return undefined;
	let request: { v?: unknown; args?: unknown } | null;
	try {
		request = JSON.parse(prefill) as typeof request;
	} catch {
		return undefined;
	}
	const args = request?.v === 1 ? request.args : undefined;
	return typeof args === "object" && args !== null && !Array.isArray(args) ? (args as BoardArgs) : undefined;
}

function signalOf(line: string): LeadSignal | undefined {
	let event: unknown;
	try {
		event = JSON.parse(line);
	} catch {
		return undefined;
	}
	if (typeof event !== "object" || event === null || Array.isArray(event)) return undefined;
	const pi = event as PiEvent;
	if (pi.type === "agent_start") return { kind: "run_started" };
	if (pi.type === "agent_settled") return { kind: "stopped" };
	if (pi.type === "response" && pi.command === "get_session_stats") {
		const data = pi.data;
		const usage = data?.contextUsage;
		return {
			kind: "stats",
			percent: typeof usage?.percent === "number" ? usage.percent : null,
			window: typeof usage?.contextWindow === "number" ? usage.contextWindow : null,
			cost: typeof data?.cost === "number" ? data.cost : null,
		};
	}
	if (pi.type === "response" && pi.command === "prompt") {
		const queued = pi.success === true && (pi.data?.disposition === "started" || pi.data?.disposition === "queued");
		return { kind: "steer_answered", answer: queued ? "queued" : "refused" };
	}
	if (pi.type === "extension_ui_request" && pi.method === "editor" && typeof pi.id === "string") {
		return { kind: "board_call", callId: pi.id, args: pi.title === "priority-board" ? argsOf(pi.prefill) : undefined };
	}
	return undefined;
}

const MODEL_FLAGS = ["--provider", "--model"];

/** The model flags of a lead, then the extra arguments. A model replaces the model flags of the extra arguments. */
function withModel(model: string, extraArgs: string[]): string[] {
	if (model === "") return extraArgs;
	const { provider, modelId } = modelRef(model);
	const others = extraArgs.filter((arg, at) => !MODEL_FLAGS.includes(arg) && !MODEL_FLAGS.includes(extraArgs[at - 1] ?? ""));
	return ["--provider", provider, "--model", modelId, ...others];
}

function modelOf(hostModel: string, extraArgs: string[]): string {
	const after = new Map(extraArgs.map((arg, at) => [arg, extraArgs[at + 1]]));
	const [provider, modelId] = MODEL_FLAGS.map((flag) => after.get(flag));
	if (hostModel === "") return provider !== undefined && modelId !== undefined ? `${provider}/${modelId}` : "";
	const host = modelRef(hostModel);
	return `${provider ?? host.provider}/${modelId ?? host.modelId}`;
}

const OPENROUTER_LIST = "https://openrouter.ai/api/v1/models";

/** The table of `pi --list-models` starts each row with the provider and the model. The list of OpenRouter is JSON, with ids that have no provider. */
function modelListed(output: string, model: string): boolean {
	if (!output.startsWith("{")) return output.split("\n").some((line) => line.split(/\s+/, 2).join("/") === model);
	try {
		const { data } = JSON.parse(output) as { data?: { id?: unknown }[] };
		return Array.isArray(data) && data.some((entry) => `openrouter/${entry?.id}` === model);
	} catch {
		return false;
	}
}

function leadCommand(start: LeadStart): HarnessCommand {
	const folder = posix.join(start.agentDir, "extensions");
	const extension = posix.join(folder, "priority-board.ts");
	const routing = posix.join(folder, "openrouter-routing.ts");
	const tools = start.sandboxed ? ["--tools", "+grep,+find,+ls"] : start.board ? ["-e", extension, "-e", routing] : [];
	// Only the sandbox gives a lead its own agent folder, the one that its harness reads these files from.
	const subAgents = start.sandboxed && start.subAgentModel ? subAgentFiles(start.agentDir, start.subAgentModel) : [];
	return {
		args: ["--mode", "rpc", "--session", start.sessionFile, ...tools, ...withModel(start.model, start.extraArgs)],
		// The extension reads the role prompt beside it. Pi loads only the .ts and .js files of that folder as extensions.
		files: start.board
			? [{ path: extension, text: BOARD_EXTENSION }, { path: posix.join(folder, "team_lead.md"), text: start.rolePrompt }, { path: routing, text: routingExtension(openRouterIgnore()) }, ...subAgents]
			: [],
	};
}

function inspectorCommand(program: string, question: string, model: string): string[] {
	const args = ["-p", "--no-session", "--no-mcp", "--no-extensions", "--no-skills", "--tools", INSPECTION_TOOLS.join(","), "--model", model, `${PREAMBLE}${question}`];
	const ignore = openRouterIgnore();
	if (ignore.length === 0) return [program, ...args];
	const text = routingExtension(ignore);
	return ["bash", "-c", WITH_EXTENSION, "routed", createHash("sha256").update(text).digest("hex").slice(0, 16), text, program, ...args];
}

export const piHarness: CodingHarnessAdapter = {
	program: "pi",
	agentDirVariable: "PI_CODING_AGENT_DIR",
	sessionFile: (sessionDir, childId) => `${sessionDir}/${childId}.jsonl`,
	modelOf,
	modelListArgs: () => ["--list-models"],
	modelListed,
	providerListCommand: (model) => (model.startsWith("openrouter/") ? ["curl", "-fsS", "--max-time", "60", OPENROUTER_LIST] : undefined),
	leadCommand,
	inspectorCommand,
	signalOf,
	taskLine: (text) => jsonLine({ type: "prompt", message: text }),
	steerLine: (text) => jsonLine({ type: "prompt", message: text, streamingBehavior: "steer" }),
	statsLine: () => jsonLine({ type: "get_session_stats" }),
	boardAnswerLine: (callId, result: BridgeResult) => jsonLine({ type: "extension_ui_response", id: callId, value: JSON.stringify(result) }),
	session: piSession,
};
