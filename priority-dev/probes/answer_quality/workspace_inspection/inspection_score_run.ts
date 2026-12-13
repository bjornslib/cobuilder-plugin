// The third orchestrator score run: the tuned prompt, which may inspect the workspace of the team lead once for each stop.
// Run: `node inspection_score_run.ts <corrected-set.jsonl> --tuning <f> --tuned-answers <f> --answers <f> --report <f> [--model m] [--judge m] [--inspector-model m] [--tmp <dir>] [--inspect offer|always]`.
// Exit 0: the answers file and the report are written. Exit 1: the set fails its check; stdout says why, and nothing is written. Exit 2: a file is missing or unreadable, or --inspect is not offer or always.
// Env: OLLAMA_API_KEY for the Ollama client. ANSWER_QUALITY_CLIENT_MODULE names a module that exports modelClient(), and INSPECTION_PROCESS_MODULE a module
// that exports processPort(); each is used instead of the real one (tests).
// Output: counts, row ids, and paths only. The question, response, reference, answer, and inspection text stay out of stdout, stderr, and the report.
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { clientFromEnvironment, DEFAULT_MODEL, defaultJudge, option, REPORT_PROMPT_PATH, scoreOrchestrator, type AnswerFunction, type OrchestratorScore } from "../answer_quality_score.ts";
import { escalationsOf } from "../orchestrator_tuning/escalation.ts";
import type { OrchestratorTuning } from "../orchestrator_tuning/orchestrator_instructions.ts";
import { recomputeScore } from "../orchestrator_tuning/saved_answers.ts";
import { readTuning } from "../orchestrator_tuning/tuned_score_run.ts";
import { checkQuestionSet, parseQuestionSet } from "../team_lead_question.ts";
import { DEFAULT_INSPECTOR_MODEL } from "../../../hosts/durable/workspace_inspection/workspace_inspection.ts";
import { inspectionAnswer, type InspectionMode } from "./inspection_answer.ts";
import { renderInspectionReport, type InspectionCounts } from "./inspection_report.ts";
import { processPort as localProcessPort } from "./local_process_port.ts";

const REQUIRED = ["--tuning", "--tuned-answers", "--answers", "--report"] as const;
const USAGE = `usage: node inspection_score_run.ts <corrected-set.jsonl> ${REQUIRED.map((name) => `${name} <f>`).join(" ")} [--model m] [--judge m] [--inspector-model m] [--tmp <dir>] [--inspect offer|always]\n`;
const MODES: readonly InspectionMode[] = ["offer", "always"];

type Inputs = { set: string; tuning: OrchestratorTuning; tunedAnswers: string; tuned: OrchestratorScore; mode: InspectionMode; flags: Record<(typeof REQUIRED)[number], string> };

/** Every input of the run, or null when a file is missing or unreadable, or the inspection mode is unknown. */
function readInputs(args: string[]): Inputs | null {
	const mode = (option(args, "--inspect") ?? "offer") as InspectionMode;
	if (!MODES.includes(mode)) return null;
	const flags = Object.fromEntries(REQUIRED.map((name) => [name, option(args, name)])) as Record<(typeof REQUIRED)[number], string | undefined>;
	const set = args[0];
	if (set === undefined || set.startsWith("--") || !existsSync(set) || REQUIRED.some((name) => flags[name] === undefined)) return null;
	const given = flags as Record<(typeof REQUIRED)[number], string>;
	if (!existsSync(given["--tuning"]) || !existsSync(given["--tuned-answers"])) return null;
	const tuning = readTuning(given["--tuning"]);
	if (tuning === null) return null;
	const tunedAnswers = readFileSync(given["--tuned-answers"], "utf8");
	try {
		return { set, tuning, tunedAnswers, tuned: recomputeScore(tunedAnswers), mode, flags: given };
	} catch {
		return null;
	}
}

/** The process port of the inspections: the local one, or the one of the module that INSPECTION_PROCESS_MODULE names. */
async function portFromEnvironment(): Promise<ProcessPort> {
	const portModule = process.env.INSPECTION_PROCESS_MODULE;
	if (portModule === undefined) return localProcessPort();
	// The module is chosen at run time by the env var, so a static import cannot name it.
	const offline: { processPort(): ProcessPort } = await import(pathToFileURL(portModule).href);
	return offline.processPort();
}

/** The inspection counts of a saved answers file of the inspection run. */
function countsOf(savedAnswers: string): InspectionCounts {
	const counts: InspectionCounts = { inspected: [], failed: [], noWorkspace: {} };
	for (const line of savedAnswers.split("\n").filter((text) => text.trim() !== "")) {
		const { id, workspace, inspection } = JSON.parse(line) as { id: string; workspace?: unknown; inspection?: { ok: boolean } | null };
		if (typeof workspace === "string" && workspace !== "replayed") counts.noWorkspace[id] = workspace;
		if (inspection === undefined || inspection === null) continue;
		counts.inspected.push(id);
		if (!inspection.ok) counts.failed.push(id);
	}
	return counts;
}

async function main(args: string[]): Promise<number> {
	const inputs = readInputs(args);
	if (inputs === null) {
		process.stderr.write(USAGE);
		return 2;
	}
	const { rows, badLines } = parseQuestionSet(readFileSync(inputs.set, "utf8"));
	const check = checkQuestionSet(rows);
	if (!check.ok || badLines.length > 0) {
		process.stdout.write(`${JSON.stringify({ ...check, ok: false, badLines })}\n`);
		return 1;
	}
	const { flags, mode } = inputs;
	const model = option(args, "--model") ?? DEFAULT_MODEL;
	const judge = option(args, "--judge") ?? defaultJudge();
	const inspectorModel = option(args, "--inspector-model") ?? DEFAULT_INSPECTOR_MODEL;
	const tmpRoot = option(args, "--tmp") ?? mkdtempSync(join(tmpdir(), "workspace-inspection-"));
	const inspect = inspectionAnswer(inputs.tuning, { ports: await portFromEnvironment(), inspectorModel, tmpRoot, mode });
	const answer: AnswerFunction = async (...call) => {
		const answered = await inspect(...call);
		return { ...answered, extra: { ...answered.extra, mode } };
	};
	const score = await scoreOrchestrator(rows, model, judge, await clientFromEnvironment(), { answer, answersFile: flags["--answers"] });
	const saved = readFileSync(flags["--answers"], "utf8");
	const counts = countsOf(saved);
	const escalations = { tuned: escalationsOf(inputs.tunedAnswers, rows), inspection: escalationsOf(saved, rows) };
	const setup = { model, judge, promptPath: REPORT_PROMPT_PATH, inspectorModel, mode, instructionsFile: flags["--tuning"], tunedAnswersFile: flags["--tuned-answers"], answersFile: flags["--answers"] };
	writeFileSync(flags["--report"], renderInspectionReport({ setup, tuned: inputs.tuned, inspection: score, counts, escalations }));
	const interval = `${score.interval[0].toFixed(3)}..${score.interval[1].toFixed(3)}`;
	const found = `inspections=${counts.inspected.length} no_workspace=${Object.keys(counts.noWorkspace).length} inspection_failures=${counts.failed.length} escalations=${escalations.inspection.escalated.length}`;
	process.stdout.write(`n=${score.perQuestion.length} mean=${score.mean.toFixed(3)} interval=${interval} ${found} report=${flags["--report"]}\n`);
	return 0;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2));
