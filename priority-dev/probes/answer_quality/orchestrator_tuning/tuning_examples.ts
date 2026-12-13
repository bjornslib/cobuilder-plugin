// Collects the tuning examples: stops of Pi sessions outside the question set, with the engineer's own next message as the reply.
// The orchestrator prompt of the tuned run shows these examples. No example may come from the set, and no reply may carry the text of a reference.
import { basename } from "node:path";
import type { LeadQuestion } from "../team_lead_question.ts";
import { sessionIsAutomated, stopsOf, type SessionEntry } from "../team_lead_stop.ts";

export type TuningExample = { sessionFile: string; question: string; lastResponse: string; reply: string };
export type Session = { file: string; entries: SessionEntry[] };
export type Collected = { examples: TuningExample[]; sessionsUsed: string[]; skipped: Record<string, number> };

/** A reply that shares this many characters in a row with a reference of the set carries the reference. */
const SHARED_WINDOW = 60;

const collapse = (text: string): string => text.replace(/\s+/g, " ").trim();

type SetIndex = { files: Set<string>; responses: Set<string>; references: string[] };

const indexOf = (set: LeadQuestion[]): SetIndex => ({
	files: new Set(set.map((row) => basename(row.sessionFile))),
	responses: new Set(set.map((row) => collapse(row.lastResponse))),
	references: set.map((row) => collapse(row.reference)),
});

const sessionIsInSet = (file: string, index: SetIndex): boolean => index.files.has(basename(file));

function sharesText(reply: string, references: string[]): boolean {
	const text = collapse(reply);
	for (let start = 0; start + SHARED_WINDOW <= text.length; start += 1) {
		const window = text.slice(start, start + SHARED_WINDOW);
		if (references.some((reference) => reference.includes(window))) return true;
	}
	return false;
}

/** Why the example cannot tune the orchestrator, or null when it can. */
function leakOf(example: TuningExample, index: SetIndex): string | null {
	if (sessionIsInSet(example.sessionFile, index)) return "session_in_set";
	if (index.responses.has(collapse(example.lastResponse))) return "stop_in_set";
	if (sharesText(example.reply, index.references)) return "reply_shares_text_with_reference";
	return null;
}

/** The positions of the examples that leak, for the references of every row of the lists that are given. */
export function leakingExamples(examples: TuningExample[], ...sets: LeadQuestion[][]): number[] {
	const index = indexOf(sets.flat());
	return examples.flatMap((example, position) => (leakOf(example, index) === null ? [] : [position]));
}

const count = (skipped: Record<string, number>, reason: string, by = 1): void => {
	skipped[reason] = (skipped[reason] ?? 0) + by;
};

/** The examples of the sessions in order, and then of the stops in order. The first copy of a stop keeps it, because a forked session copies the stops of its parent. `skipped` counts what gave nothing, by reason. */
export function collectTuningExamples(sessions: Iterable<Session>, set: LeadQuestion[], options: { limit?: number } = {}): Collected {
	const index = indexOf(set);
	const limit = options.limit ?? Number.POSITIVE_INFINITY;
	const examples: TuningExample[] = [];
	const sessionsUsed: string[] = [];
	const skipped: Record<string, number> = {};
	const seen = new Set<string>();
	for (const session of sessions) {
		if (examples.length >= limit) break;
		if (sessionIsInSet(session.file, index)) count(skipped, "session_in_set");
		else if (session.entries[0]?.type !== "session") count(skipped, "file_is_not_a_pi_session");
		else if (sessionIsAutomated(session.entries)) count(skipped, "automated_session");
		else {
			const report = stopsOf(session.entries);
			for (const [reason, n] of Object.entries(report.skipped)) count(skipped, reason, n);
			const before = examples.length;
			for (const stop of report.stops) {
				if (examples.length >= limit) break;
				const example = { sessionFile: session.file, question: stop.question, lastResponse: stop.lastResponse, reply: stop.reference };
				const key = collapse(stop.lastResponse);
				const leak = seen.has(key) ? "duplicate_stop" : leakOf(example, index);
				if (leak !== null) count(skipped, leak);
				else {
					seen.add(key);
					examples.push(example);
				}
			}
			if (examples.length > before) sessionsUsed.push(session.file);
		}
	}
	return { examples, sessionsUsed, skipped };
}
