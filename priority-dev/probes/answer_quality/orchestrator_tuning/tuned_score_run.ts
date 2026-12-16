// The second orchestrator score run: the tuned prompt, on the labels as the engineer corrected them.
// Run: `node tuned_score_run.ts <questions.jsonl> --feedback <f> --tuning <f> --first-answers <f> --answers <f> --corrected-set <f> --report <f> --engineer <login> --date <YYYY-MM-DD> [--model <m>] [--judge <m>] [--from-saved]`.
// --from-saved reads the tuned run from the --answers file instead of writing it, and makes no model call. It renders the report again from the two saved answers files.
// Exit 0: the corrected set, the answers file, and the report are written. Exit 1: the corrected set fails its check, or tuning material leaks; stdout says why, and nothing is written.
// Exit 2: a file is missing or unreadable, or --from-saved has no saved tuned answers file.
// Env: OLLAMA_API_KEY for the Ollama client. ANSWER_QUALITY_CLIENT_MODULE names a module that exports modelClient(), used instead of Ollama (tests).
// Output: counts, row ids, and example positions only. The question, response, reference, answer, and example text stay out of stdout, stderr, and the report.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { clientFromEnvironment, DEFAULT_MODEL, defaultJudge, option, REPORT_PROMPT_PATH, scoreOrchestrator, type OrchestratorScore } from "../answer_quality_score.ts";
import { checkQuestionSet, parseQuestionSet, type LeadQuestion } from "../team_lead_question.ts";
import { applyLabelFeedback, readFeedback, type LabelFeedbackCounts } from "./label_feedback.ts";
import { escalationsOf } from "./escalation.ts";
import { tunedOrchestratorPrompt, type OrchestratorTuning } from "./tuned_orchestrator_prompt.ts";
import { recomputeScore } from "./saved_answers.ts";
import { renderTunedScoreReport } from "./tuned_score_report.ts";
import { leakingExamples } from "./tuning_examples.ts";

const REQUIRED = ["--feedback", "--tuning", "--first-answers", "--answers", "--corrected-set", "--report", "--engineer", "--date"] as const;
const USAGE = `usage: node tuned_score_run.ts <questions.jsonl> ${REQUIRED.map((name) => `${name} <x>`).join(" ")} [--model <m>] [--judge <m>] [--from-saved]\n`;

const fail = (body: Record<string, unknown>): number => {
	process.stdout.write(`${JSON.stringify({ ...body, ok: false })}\n`);
	return 1;
};

export const readTuning = (file: string): OrchestratorTuning | null => {
	try {
		const value = JSON.parse(readFileSync(file, "utf8")) as Partial<OrchestratorTuning>;
		return typeof value.instructions === "string" && Array.isArray(value.examples) ? { instructions: value.instructions, examples: value.examples } : null;
	} catch {
		return null;
	}
};

type Inputs = { rows: LeadQuestion[]; tuning: OrchestratorTuning; firstAnswers: string; flags: Record<(typeof REQUIRED)[number], string> };

/** Every input of the run, or null when a file is missing or unreadable. */
function readInputs(args: string[]): (Inputs & { feedback: NonNullable<ReturnType<typeof readFeedback>> }) | null {
	const flags = Object.fromEntries(REQUIRED.map((name) => [name, option(args, name)])) as Record<(typeof REQUIRED)[number], string | undefined>;
	const questions = args[0];
	if (questions === undefined || questions.startsWith("--") || !existsSync(questions) || REQUIRED.some((name) => flags[name] === undefined)) return null;
	const given = flags as Record<(typeof REQUIRED)[number], string>;
	if (![given["--feedback"], given["--tuning"], given["--first-answers"]].every((file) => existsSync(file))) return null;
	const [feedback, tuning] = [readFeedback(given["--feedback"]), readTuning(given["--tuning"])];
	if (feedback === null || tuning === null) return null;
	return { rows: parseQuestionSet(readFileSync(questions, "utf8")).rows, tuning, feedback, firstAnswers: readFileSync(given["--first-answers"], "utf8"), flags: given };
}

type Corrected = { rows: LeadQuestion[]; counts: LabelFeedbackCounts };

/** The corrected set, or the output of the failed check. A tuning example that leaks fails the run, because the tuned score would no longer measure the orchestrator. */
function correctedSet({ rows, tuning, feedback, flags }: ReturnType<typeof readInputs> & object): Corrected | Record<string, unknown> {
	let corrected: Corrected;
	try {
		corrected = applyLabelFeedback(rows, feedback, { confirmedBy: flags["--engineer"], confirmedOn: flags["--date"] });
	} catch (error) {
		return { reason: error instanceof Error ? error.message : "feedback cannot be applied" };
	}
	const check = checkQuestionSet(corrected.rows);
	if (!check.ok) return check;
	const leaking = leakingExamples(tuning.examples, rows, corrected.rows);
	return leaking.length > 0 ? { leakingExamples: leaking } : corrected;
}

/** The score of a saved answers text, or null with the reason on stderr. */
function savedScore(savedAnswers: string, name: string): OrchestratorScore | null {
	try {
		return recomputeScore(savedAnswers);
	} catch {
		process.stderr.write(`the ${name} file is not a saved answers file\n`);
		return null;
	}
}

async function main(args: string[]): Promise<number> {
	const inputs = readInputs(args);
	if (inputs === null) {
		process.stderr.write(USAGE);
		return 2;
	}
	const corrected = correctedSet(inputs);
	if (!("counts" in corrected)) return fail(corrected);
	const first = savedScore(inputs.firstAnswers, "first-answers");
	if (first === null) return 2;
	const { flags, tuning } = inputs;
	const fromSaved = args.includes("--from-saved");
	if (fromSaved && !existsSync(flags["--answers"])) {
		process.stderr.write("--from-saved needs the saved answers file of the tuned run\n");
		return 2;
	}
	const model = option(args, "--model") ?? DEFAULT_MODEL;
	const judge = option(args, "--judge") ?? defaultJudge();
	writeFileSync(flags["--corrected-set"], corrected.rows.map((row) => `${JSON.stringify(row)}\n`).join(""));
	const started = Date.now();
	const tuned = fromSaved
		? savedScore(readFileSync(flags["--answers"], "utf8"), "answers")
		: await scoreOrchestrator(corrected.rows, model, judge, await clientFromEnvironment(), { prompt: tunedOrchestratorPrompt(tuning), answersFile: flags["--answers"] });
	if (tuned === null) return 2;
	const shared = { model, judge, promptPath: REPORT_PROMPT_PATH };
	const sessionsUsed = new Set(tuning.examples.map((example) => example.sessionFile)).size;
	const run = { ...shared, score: tuned, instructionsFile: flags["--tuning"], answersFile: flags["--answers"], examples: tuning.examples.length, sessionsUsed };
	const escalations = { first: escalationsOf(inputs.firstAnswers, corrected.rows), tuned: escalationsOf(readFileSync(flags["--answers"], "utf8"), corrected.rows) };
	const rows = [...inputs.rows, ...corrected.rows];
	writeFileSync(flags["--report"], renderTunedScoreReport({ first: { ...shared, score: first }, tuned: run, labelFeedback: corrected.counts, escalations, rows }));
	const failures = tuned.perQuestion.filter((entry) => /^(Judge|Orchestrator) failed/.test(entry.note)).length;
	const seconds = ((Date.now() - started) / 1000).toFixed(0);
	const escalated = `escalations=${escalations.tuned.escalated.length} flagged=${escalations.tuned.flagged.length}`;
	process.stdout.write(`n=${tuned.perQuestion.length} mean=${tuned.mean.toFixed(3)} interval=${tuned.interval[0].toFixed(3)}..${tuned.interval[1].toFixed(3)} failures=${failures} ${escalated} seconds=${seconds} report=${flags["--report"]}\n`);
	return 0;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2));
