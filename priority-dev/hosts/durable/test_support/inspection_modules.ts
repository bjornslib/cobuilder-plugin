import type { ProcessPort } from "../../../core/host_ports.ts";
import type { TranscriptRef } from "../stop_delivery/team_lead_route.ts";
import type { LaunchOptions } from "../secret_sharing/team_lead_launch.ts";
import { exportOf } from "./host_modules.ts";
import { fakeProcessPort, READ_OUTPUT } from "./process_port.ts";

/**
 * The pinned contract of slice 21, the workspace inspection.
 *   - workspace_inspection/workspace_inspection.ts: inspectionArgv, inspectWorkspaceAt, teamLeadFolder.
 *   - coding_harness/pi/pi_harness.ts: INSPECTION_TOOLS, the read-only tools of the inspector session.
 *   - workspace_inspection/inspection_quote.ts: quoteInspection, which escapes with the two functions that stop_delivery/team_lead_data_quote.ts exports.
 *   - workspace_inspection/workspace_inspection_tool.ts: the Durable tool `inspect_workspace` that the oversight host offers.
 */
export type InspectionResult = { ok: true; answer: string } | { ok: false; reason: string };
export type InspectionArgv = (question: string, model: string, launch: LaunchOptions | undefined, folder: string) => string[];
export type InspectWorkspaceAt = (ports: ProcessPort, cwd: string, question: string, options: { model: string; timeoutMs?: number; launch?: LaunchOptions }) => Promise<InspectionResult>;
export type TeamLeadFolder = (ports: ProcessPort, ref: TranscriptRef) => Promise<string | null>;
export type QuoteInspection = (childId: string, question: string, result: InspectionResult) => string;
export type Escape = (text: string) => string;

const INSPECTION_FILE = "../workspace_inspection/workspace_inspection.ts";
const HARNESS_FILE = "../coding_harness/pi/pi_harness.ts";
export const loadInspectionArgv = () => exportOf<InspectionArgv>(INSPECTION_FILE, "inspectionArgv");
export const loadInspectWorkspaceAt = () => exportOf<InspectWorkspaceAt>(INSPECTION_FILE, "inspectWorkspaceAt");
export const loadTeamLeadFolder = () => exportOf<TeamLeadFolder>(INSPECTION_FILE, "teamLeadFolder");
export const loadQuoteInspection = () => exportOf<QuoteInspection>("../workspace_inspection/inspection_quote.ts", "quoteInspection");
export const loadEscapeData = () => exportOf<Escape>("../stop_delivery/team_lead_data_quote.ts", "escapeData");
export const loadEscapeAttribute = () => exportOf<Escape>("../stop_delivery/team_lead_data_quote.ts", "escapeAttribute");

/** The constant list of tools of the inspector session, or undefined when the module does not export it. */
export async function inspectionTools(): Promise<unknown> {
	// A variable specifier keeps a missing module a failing assertion, not an import error.
	const loaded: Record<string, unknown> = await import(/* @vite-ignore */ HARNESS_FILE).catch(() => ({}));
	return loaded.INSPECTION_TOOLS;
}

/** The flags of the inspector session, in order, up to the prompt. */
export const INSPECTOR_FLAGS = ["pi", "-p", "--no-session", "--no-mcp", "--no-extensions", "--no-skills", "--tools", "read,grep,find,ls", "--model"];
export const DEFAULT_INSPECTOR_MODEL = "openrouter/deepseek/deepseek-v4-pro-0813";
export const INSPECTION_ANSWER = "FAKE-INSPECTION-ANSWER: the tests in reader.test.ts fail on the queue order.";

export type PortCall = { argv: string[]; cwd: string; timeoutMs: number };
/** What the fake `pi` prints, or "throw" for a port that throws (a timeout). */
export type PiReply = { exitCode: number; stdout: string; stderr?: string } | "throw";

/**
 * `fakeProcessPort` of the team lead machine, plus two commands:
 *   - `head -n <k> <file>`: the first k lines of the file from `files`; exit 1 when the file is missing.
 *   - `pi ...`: the `pi` reply. By default exit 0 with INSPECTION_ANSWER.
 * `calls` lists every run, in order, and `piCalls()` the runs of `pi`.
 */
export function inspectionProcessPort(files: Record<string, string>, pi: PiReply = { exitCode: 0, stdout: `${INSPECTION_ANSWER}\n` }, readOutput: object = READ_OUTPUT) {
	const base = fakeProcessPort(files, readOutput);
	const calls: PortCall[] = [];
	const isFolderLaunch = (argv: string[]) => argv[0] === "bash" && argv[1] === "-c" && argv[2] === 'cd "$1" && shift && exec "$@"';
	const port: ProcessPort = {
		async run(argv, options) {
			calls.push({ argv: [...argv], cwd: options.cwd, timeoutMs: options.timeoutMs });
			if (argv[0] === "head") {
				const text = files[argv.at(-1) as string];
				const count = Number(argv[argv.indexOf("-n") + 1] ?? "10");
				if (text === undefined) return { exitCode: 1, stdout: "", stderr: `head: ${argv.at(-1)}: No such file or directory` };
				return { exitCode: 0, stdout: `${text.split("\n").slice(0, count).join("\n")}\n`, stderr: "" };
			}
			if (argv[0] === "pi" || isFolderLaunch(argv)) {
				if (pi === "throw") throw new Error("the command timed out");
				return { stderr: "", ...pi };
			}
			return base.port.run(argv, options);
		},
	};
	return {
		port,
		calls,
		piCalls: () => calls.filter((call) => call.argv[0] === "pi" || isFolderLaunch(call.argv)),
	};
}
