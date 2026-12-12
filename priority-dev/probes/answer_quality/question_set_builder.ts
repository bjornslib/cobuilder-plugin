// Builds the team-lead question set from the engineer's real Pi sessions.
// Run from this folder:
//   node question_set_builder.ts build [--limit 130] [--per-session 4]   read the sessions, add new candidates to the set, and write the manifest and the review file
//   node question_set_builder.ts manifest                                 write the manifest again from the set, for example after the confirmations
// The set holds private transcript text, so it sits in priority-dev/fixtures/real/, which Git ignores. The manifest holds no text: ids, hashes, and confirmations.
// The build never changes a row that the set already holds, so a reference or a confirmation that the review wrote stays.
// The output of this script holds counts, ids, and paths only.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseQuestionSet, type LeadQuestion } from "./team_lead_question.ts";
import { sessionIsAutomated, stopsOf, type SessionEntry } from "./team_lead_stop.ts";

const PRIORITY_DEV = fileURLToPath(new URL("../../", import.meta.url));
const REAL_FIXTURES = join(PRIORITY_DEV, "fixtures", "real");
const SET_FILE = join(REAL_FIXTURES, "team_lead_questions.jsonl");
const REVIEW_FILE = join(REAL_FIXTURES, "team_lead_questions.review.md");
const MANIFEST_FILE = fileURLToPath(new URL("./team_lead_questions.manifest.json", import.meta.url));
const REVIEW_RESPONSE_CHARS = 600;

type ManifestRow = { id: string; sessionFile: string; leafId: string; sha256: string; confirmedBy: string; confirmedOn: string };

const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");
const rowHash = (row: LeadQuestion): string => sha256(row.question + row.lastResponse + row.reference);

/** The id of a stop is stable: it comes from the session file name and the leaf, so a new session never renumbers the others. */
const idOf = (sessionFile: string, leafId: string): string => `q-${sha256(`${basename(sessionFile)}:${leafId}`).slice(0, 8)}`;

function sessionFilesOf(folder: string, recursive: boolean): string[] {
	if (!existsSync(folder)) return [];
	return readdirSync(folder, { withFileTypes: true, recursive })
		.filter((entry) => entry.isFile() && entry.name.endsWith(".jsonl"))
		.map((entry) => join(entry.parentPath, entry.name))
		.sort();
}

function readSession(file: string): SessionEntry[] {
	const entries: SessionEntry[] = [];
	for (const line of readFileSync(file, "utf8").split("\n")) {
		try {
			entries.push(JSON.parse(line) as SessionEntry);
		} catch {
			// A line that is not JSON is not an entry.
		}
	}
	return entries;
}

type Harvest = { candidates: LeadQuestion[]; skipped: Record<string, number>; sessionsRead: number };

function count(report: Record<string, number>, reason: string, by = 1): void {
	report[reason] = (report[reason] ?? 0) + by;
}

/** Every candidate of every Pi session in the files. The first file that holds a stop keeps it, because a forked session copies the stops of its parent. */
function harvest(files: string[]): Harvest {
	const candidates: LeadQuestion[] = [];
	const skipped: Record<string, number> = {};
	const seenResponses = new Set<string>();
	let sessionsRead = 0;
	for (const file of files) {
		const entries = readSession(file);
		if (entries[0]?.type !== "session") {
			count(skipped, "file_is_not_a_pi_session");
			continue;
		}
		if (sessionIsAutomated(entries)) {
			count(skipped, "automated_session");
			continue;
		}
		sessionsRead += 1;
		const report = stopsOf(entries);
		for (const [reason, n] of Object.entries(report.skipped)) count(skipped, reason, n);
		for (const stop of report.stops) {
			const key = sha256(stop.lastResponse);
			if (seenResponses.has(key)) {
				count(skipped, "duplicate_stop");
				continue;
			}
			seenResponses.add(key);
			const { leafId, question, lastResponse, reference } = stop;
			candidates.push({ id: idOf(file, leafId), sessionFile: file, leafId, question, lastResponse, reference, confirmedBy: "", confirmedOn: "" });
		}
	}
	return { candidates, skipped, sessionsRead };
}

/** Pick new candidates up to `limit` rows in all. A candidate comes in the order of its id hash, which is fixed and unrelated to the date, and a session gives at most `perSession`. */
function select(fresh: LeadQuestion[], kept: LeadQuestion[], limit: number, perSession: number): { chosen: LeadQuestion[]; dropped: number } {
	const perFile = new Map<string, number>();
	for (const row of kept) perFile.set(row.sessionFile, (perFile.get(row.sessionFile) ?? 0) + 1);
	const chosen: LeadQuestion[] = [];
	for (const candidate of [...fresh].sort((a, b) => sha256(a.id).localeCompare(sha256(b.id)))) {
		const used = perFile.get(candidate.sessionFile) ?? 0;
		if (kept.length + chosen.length >= limit || used >= perSession) continue;
		perFile.set(candidate.sessionFile, used + 1);
		chosen.push(candidate);
	}
	return { chosen, dropped: fresh.length - chosen.length };
}

const tailOf = (text: string, limit: number): string => (text.length > limit ? `…${text.slice(text.length - limit)}` : text);

function reviewText(rows: LeadQuestion[]): string {
	const blocks = rows.map((row) =>
		[
			`## ${row.id}  (${basename(row.sessionFile)})`,
			"",
			"**Question**",
			"",
			row.question,
			"",
			"**Last response (tail)**",
			"",
			tailOf(row.lastResponse, REVIEW_RESPONSE_CHARS),
			"",
			"**Proposed reference**",
			"",
			row.reference,
			"",
		].join("\n"),
	);
	return `# Team-lead question review (${rows.length} candidates, local only, never commit)\n\n${blocks.join("\n")}`;
}

function manifestOf(rows: LeadQuestion[]): ManifestRow[] {
	return rows.map((row) => ({ id: row.id, sessionFile: basename(row.sessionFile), leafId: row.leafId, sha256: rowHash(row), confirmedBy: row.confirmedBy, confirmedOn: row.confirmedOn }));
}

function readSet(): LeadQuestion[] {
	return existsSync(SET_FILE) ? parseQuestionSet(readFileSync(SET_FILE, "utf8")).rows : [];
}

const writeManifest = (rows: LeadQuestion[]): void => writeFileSync(MANIFEST_FILE, `${JSON.stringify(manifestOf(rows), null, "\t")}\n`);

function flag(args: string[], name: string, fallback: number): number {
	const at = args.indexOf(name);
	return at >= 0 ? Number(args[at + 1]) : fallback;
}

function build(args: string[]): Record<string, unknown> {
	const limit = flag(args, "--limit", 130);
	const perSession = flag(args, "--per-session", 4);
	const files = [...sessionFilesOf(join(homedir(), ".pi", "agent", "sessions"), true), ...sessionFilesOf(REAL_FIXTURES, false)];
	const found = harvest(files);
	const kept = readSet();
	const held = new Set(kept.map((row) => row.id));
	const fresh = found.candidates.filter((candidate) => !held.has(candidate.id));
	const { chosen, dropped } = select(fresh, kept, limit, perSession);
	const rows: LeadQuestion[] = [...kept, ...chosen];
	writeFileSync(SET_FILE, rows.map((row) => JSON.stringify(row)).join("\n") + "\n");
	writeFileSync(REVIEW_FILE, reviewText(rows));
	writeManifest(rows);
	const skipped = { ...found.skipped };
	count(skipped, "already_in_set", found.candidates.length - fresh.length);
	count(skipped, "not_selected", dropped);
	return { filesSeen: files.length, sessionsRead: found.sessionsRead, candidatesFound: found.candidates.length, rowsKept: kept.length, rowsAdded: chosen.length, rowsInSet: rows.length, skipped, setFile: SET_FILE, reviewFile: REVIEW_FILE, manifestFile: MANIFEST_FILE };
}

function main(args: string[]): number {
	const [command, ...rest] = args;
	if (command === "build") {
		process.stdout.write(`${JSON.stringify(build(rest), null, 2)}\n`);
		return 0;
	}
	if (command === "manifest") {
		const rows = readSet();
		writeManifest(rows);
		process.stdout.write(`${JSON.stringify({ rowsInManifest: rows.length, manifestFile: MANIFEST_FILE })}\n`);
		return 0;
	}
	process.stderr.write("usage: node question_set_builder.ts build [--limit N] [--per-session N] | manifest\n");
	return 2;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
