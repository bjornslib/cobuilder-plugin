// Builds the tuning file of the tuned run: the orchestrator instructions, and the tuning examples from the engineer's real Pi sessions outside the question set.
// Run: `node tuning_file.ts <team_lead_questions.jsonl> --out <file> [--limit 12] [--sessions <folder>]`. The default folder is ~/.pi/agent/sessions, read from the newest session to the oldest.
// Exit 0 when the file is written, 2 when the question set is missing or the folder holds no file. The file holds private transcript text, so it belongs in a Git-ignored folder.
// Output: counts only, and never a line of a session.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { option } from "../answer_quality_score.ts";
import { readSession, sessionFilesOf } from "../question_set_builder.ts";
import { parseQuestionSet } from "../team_lead_question.ts";
import { collectTuningExamples, type Session } from "./tuning_examples.ts";

// The one source of the orchestrator's decision rules: the Durable host loads the same file into its instructions.
const INSTRUCTIONS_FILE = new URL("../../../hosts/durable/orchestrator_judgement/orchestrator_instructions.md", import.meta.url);
const DEFAULT_LIMIT = 12;

/** One session at a time, so that the run reads only as many files as it needs. */
function* sessionsOf(files: string[]): Generator<Session> {
	for (const file of files) yield { file, entries: readSession(file) };
}

function main(args: string[]): number {
	const [questions, out] = [args[0], option(args, "--out")];
	const folder = option(args, "--sessions") ?? join(homedir(), ".pi", "agent", "sessions");
	if (questions === undefined || out === undefined || !existsSync(questions)) {
		process.stderr.write("usage: node tuning_file.ts <team_lead_questions.jsonl> --out <file> [--limit N] [--sessions <folder>]\n");
		return 2;
	}
	const files = sessionFilesOf(folder, true).sort((a, b) => basename(b).localeCompare(basename(a)));
	if (files.length === 0) {
		process.stderr.write("no session file in the folder\n");
		return 2;
	}
	const { rows } = parseQuestionSet(readFileSync(questions, "utf8"));
	const { examples, sessionsUsed, skipped } = collectTuningExamples(sessionsOf(files), rows, { limit: Number(option(args, "--limit") ?? DEFAULT_LIMIT) });
	writeFileSync(out, `${JSON.stringify({ instructions: readFileSync(INSTRUCTIONS_FILE, "utf8").trim(), examples }, null, "\t")}\n`);
	process.stdout.write(`${JSON.stringify({ filesSeen: files.length, examples: examples.length, sessionsUsed: sessionsUsed.length, skipped, tuningFile: out })}\n`);
	return 0;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
