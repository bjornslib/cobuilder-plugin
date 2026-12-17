import type { ProcessPort } from "../../../core/host_ports.ts";
import { inspectorArgv as narrowedInspectorArgv, type LaunchOptions } from "../secret_sharing/team_lead_launch.ts";
import type { TranscriptRef } from "../stop_delivery/team_lead_route.ts";

/** The only tools of the inspector session. None of them writes a file or runs a command. */
export const INSPECTION_TOOLS = ["read", "grep", "find", "ls"];

/** The model of the inspector session when the caller names none. */
export const DEFAULT_INSPECTOR_MODEL = "ollama/deepseek-v4-pro:cloud";
const DEFAULT_TIMEOUT_MS = 300_000;
const HEAD_TIMEOUT_MS = 60_000;

const PREAMBLE =
	"You are a read-only inspector of a workspace. Use only your tools to look at the files in the current folder. " +
	"Do not change any file. Answer the question below in a few short sentences, and name the files that you read.\n\nQuestion: ";

/**
 * The argv of one fresh `pi -p` inspector session: no session file, MCP, extension, or skill, and only INSPECTION_TOOLS.
 * With `launch`, it is the narrowed launch of the real pi: the model key variables and no vault secret.
 */
export function inspectionArgv(question: string, model: string, launch: LaunchOptions | undefined, folder: string): string[] {
	const args = ["-p", "--no-session", "--no-mcp", "--no-extensions", "--no-skills", "--tools", INSPECTION_TOOLS.join(","), "--model", model, `${PREAMBLE}${question}`];
	return launch === undefined
		? ["bash", "-c", 'cd "$1" && shift && exec "$@"', "inspect", folder, "pi", ...args]
		: narrowedInspectorArgv(launch, args, folder);
}

export type InspectionResult = { ok: true; answer: string } | { ok: false; reason: string };

/** Run one inspector session in `cwd`. The result states a failure (a nonzero exit, a blank answer, a timeout); the function never throws. */
export async function inspectWorkspaceAt(ports: ProcessPort, cwd: string, question: string, options: { model: string; timeoutMs?: number; launch?: LaunchOptions }): Promise<InspectionResult> {
	try {
		const run = await ports.run(inspectionArgv(question, options.model, options.launch, cwd), { cwd, timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS });
		if (run.exitCode !== 0) return { ok: false, reason: `pi exited with ${run.exitCode}: ${run.stderr.trim().split("\n").pop() ?? ""}` };
		const answer = run.stdout.trim();
		return answer === "" ? { ok: false, reason: "pi gave a blank answer" } : { ok: true, answer };
	} catch (error) {
		return { ok: false, reason: `pi did not finish: ${error instanceof Error ? error.message : String(error)}` };
	}
}

/** The folder of the team lead: the `cwd` of the header line of its session file, read on its machine. Null when no folder is known. */
export async function teamLeadFolder(ports: ProcessPort, ref: TranscriptRef): Promise<string | null> {
	if (ref.sessionFile === undefined) return null;
	try {
		const run = await ports.run(["head", "-n", "1", ref.sessionFile], { cwd: ".", timeoutMs: HEAD_TIMEOUT_MS });
		if (run.exitCode !== 0) return null;
		const header: unknown = JSON.parse(run.stdout.split("\n")[0] ?? "");
		const cwd = typeof header === "object" && header !== null ? (header as { cwd?: unknown }).cwd : undefined;
		return typeof cwd === "string" && cwd !== "" ? cwd : null;
	} catch {
		return null;
	}
}
