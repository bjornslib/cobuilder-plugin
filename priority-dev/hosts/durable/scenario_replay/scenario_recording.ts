// The recording of one scenario run: the goal, the team-lead stops that the orchestrator got in order, and the tool calls that it made.
// A replay feeds the stops to a fresh host, so a recording holds no vault value: the caller passes a redact function over each text.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { ConversationEntry } from "../conversation_view/conversation_entries.ts";
import type { RunView } from "../scenario_run/scenario_checks.ts";
import type { Scenario } from "../scenario_run/scenario_types.ts";
import { LATE_READING_ROW } from "../stop_delivery/team_lead_data_quote.ts";

export type Recording = { name: string; goal: string; stops: { childId: string; text: string }[]; toolCalls: string[] };

/** The opening of a team-lead stop, with the escaped childId of the team lead. A stop input starts with it. */
const STOP_OPEN = /^<team-lead-data childId="([^"]*)">/;
const ATTRIBUTE_ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"' };

/** The childId of a stop input, or undefined when the text is no stop. `escapeAttribute` is undone in one pass, so `&amp;lt;` stays `&lt;`. */
function childIdOf(text: string): string | undefined {
	const found = STOP_OPEN.exec(text);
	return found === null ? undefined : (found[1] as string).replace(/&(amp|lt|gt|quot);/g, (entity) => ATTRIBUTE_ENTITIES[entity] as string);
}

const LEAF_ROW = /\nleafId: ([^\n]*)\n/;

/**
 * One stop of each team-lead stop input, in order. A reading that came as a record of its own is no stop: it joins the text of its stop, or of the
 * newest stop of its team lead when the reading names a later leaf. It goes before the stop, so the text still ends with the last response.
 */
function stopsOf(entries: ConversationEntry[]): Recording["stops"] {
	const blocks = entries.flatMap((entry) => {
		const childId = entry.kind === "input" ? childIdOf(entry.text) : undefined;
		return childId === undefined ? [] : [{ childId, text: entry.text, leafId: LEAF_ROW.exec(entry.text)?.[1], late: entry.text.split("\n", 2)[1] === LATE_READING_ROW }];
	});
	const stops = blocks.filter((block) => !block.late);
	// A second pass: a busy orchestrator takes a record before the stop input that waits with it.
	for (const reading of blocks.filter((block) => block.late)) {
		const ofLead = stops.filter((stop) => stop.childId === reading.childId);
		const stop = ofLead.findLast((found) => found.leafId === reading.leafId) ?? ofLead.at(-1);
		if (stop !== undefined) stop.text = `${reading.text}\n${stop.text}`;
	}
	return stops.map(({ childId, text }) => ({ childId, text }));
}

/** The stops of the orchestrator, in order, and the tool names of its tool calls, in order. `redact` runs over the goal and each stop text. */
export function recordingOf(s: Pick<Scenario, "name" | "goal">, view: RunView, redact: (text: string) => string = (text) => text): Recording {
	const entries = view.conversations.filter((conversation) => conversation.kind === "orchestrator").flatMap((conversation) => conversation.entries);
	const stops = stopsOf(entries).map(({ childId, text }) => ({ childId, text: redact(text) }));
	const toolCalls = entries.flatMap((entry) => (entry.kind === "tool-call" && entry.tool !== undefined ? [entry.tool] : []));
	return { name: s.name, goal: redact(s.goal), stops, toolCalls };
}

/** Write `<dir>/<name>.recording.json` and give its path. */
export async function writeRecording(recording: Recording, dir: string): Promise<string> {
	await mkdir(dir, { recursive: true });
	const path = join(dir, `${recording.name}.recording.json`);
	await writeFile(path, `${JSON.stringify(recording, null, 2)}\n`);
	return path;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function textOf(value: unknown, field: string): string {
	if (typeof value !== "string") throw new Error(`${field} must be a text`);
	return value;
}

function stopOf(value: unknown, field: string): Recording["stops"][number] {
	if (!isObject(value)) throw new Error(`${field} must be an object`);
	return { childId: textOf(value.childId, `${field}.childId`), text: textOf(value.text, `${field}.text`) };
}

/** The recording of the file at `path`. A field of the wrong shape throws an Error that names it. */
export async function readRecording(path: string): Promise<Recording> {
	const value: unknown = JSON.parse(await readFile(path, "utf8"));
	if (!isObject(value)) throw new Error("recording must be an object");
	if (!Array.isArray(value.stops)) throw new Error("stops must be a list");
	if (!Array.isArray(value.toolCalls)) throw new Error("toolCalls must be a list");
	return {
		name: textOf(value.name, "name"),
		goal: textOf(value.goal, "goal"),
		stops: value.stops.map((stop, at) => stopOf(stop, `stops[${at}]`)),
		toolCalls: value.toolCalls.map((tool, at) => textOf(tool, `toolCalls[${at}]`)),
	};
}
