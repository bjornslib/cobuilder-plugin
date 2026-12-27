// The Pi coding harness: the one place that knows the argv, the RPC events, and the session file of Pi.
import { readFileSync } from "node:fs";
import { posix } from "node:path";
import { modelRef } from "../../conversation_host/orchestrator_model.ts";
import type { BoardArgs, BridgeResult } from "../../team_lead_board/team_lead_board_contract.ts";
import type { CodingHarnessAdapter, HarnessCommand, LeadSignal, LeadStart } from "../coding_harness.ts";
import { piSession } from "./pi_session.ts";

/** The only tools of the inspector session. None of them writes a file or runs a command. */
export const INSPECTION_TOOLS = ["read", "grep", "find", "ls"];

const PREAMBLE =
	"You are a read-only inspector of a workspace. Use only your tools to look at the files in the current folder. " +
	"Do not change any file. Answer the question below in a few short sentences, and name the files that you read.\n\nQuestion: ";

/** The Pi extension that gives a team lead its `board` tool and its role. The launch writes this text into the agent folder of the lead. */
const BOARD_EXTENSION = readFileSync(new URL("../../../../team_lead_extension/priority-board.ts", import.meta.url), "utf8");

const jsonLine = (value: object) => `${JSON.stringify(value)}\n`;

type PiEvent = {
	type?: unknown;
	command?: unknown;
	success?: unknown;
	data?: { disposition?: unknown };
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
	if (pi.type === "response" && pi.command === "prompt") {
		const queued = pi.success === true && (pi.data?.disposition === "started" || pi.data?.disposition === "queued");
		return { kind: "steer_answered", answer: queued ? "queued" : "refused" };
	}
	if (pi.type === "extension_ui_request" && pi.method === "editor" && typeof pi.id === "string") {
		return { kind: "board_call", callId: pi.id, args: pi.title === "priority-board" ? argsOf(pi.prefill) : undefined };
	}
	return undefined;
}

/** The provider and model flags of a lead. None when the model is empty or the extra arguments already name one. */
function modelArgs(model: string, extraArgs: string[]): string[] {
	if (model === "" || extraArgs.includes("--provider") || extraArgs.includes("--model")) return [];
	const { provider, modelId } = modelRef(model);
	return ["--provider", provider, "--model", modelId];
}

function leadCommand(start: LeadStart): HarnessCommand {
	const folder = posix.join(start.agentDir, "extensions");
	const extension = posix.join(folder, "priority-board.ts");
	const tools = start.sandboxed ? ["--tools", "+grep,+find,+ls"] : start.board ? ["-e", extension] : [];
	return {
		args: ["--mode", "rpc", "--session", start.sessionFile, ...tools, ...modelArgs(start.model, start.extraArgs), ...start.extraArgs],
		// The extension reads the role prompt beside it. Pi loads only the .ts and .js files of that folder as extensions.
		files: start.board ? [{ path: extension, text: BOARD_EXTENSION }, { path: posix.join(folder, "team_lead.md"), text: start.rolePrompt }] : [],
	};
}

function inspectorArgs(question: string, model: string): string[] {
	return ["-p", "--no-session", "--no-mcp", "--no-extensions", "--no-skills", "--tools", INSPECTION_TOOLS.join(","), "--model", model, `${PREAMBLE}${question}`];
}

export const piHarness: CodingHarnessAdapter = {
	program: "pi",
	agentDirVariable: "PI_CODING_AGENT_DIR",
	sessionFile: (sessionDir, childId) => `${sessionDir}/${childId}.jsonl`,
	leadCommand,
	inspectorArgs,
	signalOf,
	taskLine: (text) => jsonLine({ type: "prompt", message: text }),
	steerLine: (text) => jsonLine({ type: "prompt", message: text, streamingBehavior: "steer" }),
	boardAnswerLine: (callId, result: BridgeResult) => jsonLine({ type: "extension_ui_response", id: callId, value: JSON.stringify(result) }),
	session: piSession,
};
