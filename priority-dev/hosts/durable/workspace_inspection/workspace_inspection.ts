import type { ProcessPort } from "../../../core/host_ports.ts";
import type { CodingHarnessAdapter } from "../coding_harness/coding_harness.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { piSession } from "../coding_harness/pi/pi_session.ts";
import { inspectorArgv as narrowedInspectorArgv, type LaunchOptions } from "../secret_sharing/team_lead_launch.ts";
import type { TranscriptRef } from "../stop_delivery/team_lead_route.ts";

const DEFAULT_TIMEOUT_MS = 300_000;
const HEAD_TIMEOUT_MS = 60_000;

/**
 * The argv of one fresh inspector session of the coding harness: no session file, MCP, extension, or skill, and only its read tools.
 * With `launch`, it is the narrowed launch of the real harness: the model key variables and no vault secret.
 */
export function inspectionArgv(question: string, model: string, launch: LaunchOptions | undefined, folder: string, codingHarness: CodingHarnessAdapter = piHarness): string[] {
	const [program, ...args] = codingHarness.inspectorCommand(launch?.piPath ?? codingHarness.program, question, model) as [string, ...string[]];
	return launch === undefined
		? ["bash", "-c", 'cd "$1" && shift && exec "$@"', "inspect", folder, program, ...args]
		: narrowedInspectorArgv({ ...launch, piPath: program, codingHarness }, args, folder);
}

export type InspectionResult = { ok: true; answer: string } | { ok: false; reason: string };

/** Run one inspector session in `cwd`. The result states a failure (a nonzero exit, a blank answer, a timeout); the function never throws. */
export async function inspectWorkspaceAt(ports: ProcessPort, cwd: string, question: string, options: { model: string; timeoutMs?: number; launch?: LaunchOptions; codingHarness?: CodingHarnessAdapter }): Promise<InspectionResult> {
	const { program } = options.codingHarness ?? piHarness;
	try {
		const run = await ports.run(inspectionArgv(question, options.model, options.launch, cwd, options.codingHarness), { cwd, timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS });
		if (run.exitCode !== 0) return { ok: false, reason: `${program} exited with ${run.exitCode}: ${run.stderr.trim().split("\n").pop() ?? ""}` };
		const answer = run.stdout.trim();
		return answer === "" ? { ok: false, reason: `${program} gave a blank answer` } : { ok: true, answer };
	} catch (error) {
		return { ok: false, reason: `${program} did not finish: ${error instanceof Error ? error.message : String(error)}` };
	}
}

/** The folder of the team lead: the `cwd` of the header line of its session file, read on its machine. Null when no folder is known. */
export async function teamLeadFolder(ports: ProcessPort, ref: TranscriptRef, session = piSession): Promise<string | null> {
	if (ref.sessionFile === undefined) return null;
	try {
		const run = await ports.run(["head", "-n", "1", ref.sessionFile], { cwd: ".", timeoutMs: HEAD_TIMEOUT_MS });
		if (run.exitCode !== 0) return null;
		return session.workFolder(run.stdout) ?? null;
	} catch {
		return null;
	}
}
