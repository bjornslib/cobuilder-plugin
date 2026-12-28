import type { SessionReader } from "../coding_harness.ts";

type Entry = { id?: string; type?: string; message?: { role?: string; content?: unknown } };

/** The entries of a session file. A line that is not a JSON object is skipped. */
function entriesOf(text: string): Entry[] {
	const entries: Entry[] = [];
	for (const line of text.split("\n")) {
		try {
			const value: unknown = JSON.parse(line);
			if (typeof value === "object" && value !== null && !Array.isArray(value)) entries.push(value as Entry);
		} catch {
			// an empty or broken line holds no entry
		}
	}
	return entries;
}

/** The text of a user message: a string as it is, or the text blocks of its content joined by a newline. */
function messageText(content: unknown): string {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	const blocks: { type?: string; text?: unknown }[] = content;
	return blocks.flatMap((block) => (block.type === "text" && typeof block.text === "string" ? [block.text] : [])).join("\n");
}

/** The text blocks of the newest assistant message, joined by a newline. Thinking and tool calls stay out. */
function lastResponseOf(entries: Entry[]): string {
	for (const entry of entries.toReversed()) {
		if (entry.type !== "message" || entry.message?.role !== "assistant") continue;
		const content = entry.message.content;
		if (typeof content === "string") return content;
		const blocks: { type?: string; text?: string }[] = Array.isArray(content) ? content : [];
		return blocks.filter((block) => block.type === "text").map((block) => String(block.text)).join("\n");
	}
	return "";
}

export const piSession: SessionReader = {
	sessionId(text) {
		const header = entriesOf(text.split("\n", 1)[0] ?? "")[0];
		return header?.type === "session" ? header.id : undefined;
	},
	newestLeafId(text) {
		return entriesOf(text).reduceRight<string | undefined>(
			(found, entry) => found ?? (entry.type !== "session" && typeof entry.id === "string" ? entry.id : undefined),
			undefined,
		);
	},
	lastResponse(text) {
		return lastResponseOf(entriesOf(text));
	},
	holdsSteer(text, afterLeafId, steer) {
		const entries = entriesOf(text);
		const stop = entries.findIndex((entry) => entry.type !== "session" && entry.id === afterLeafId);
		if (stop < 0) return undefined;
		return entries
			.slice(stop + 1)
			.some((entry) => entry.type === "message" && entry.message?.role === "user" && messageText(entry.message.content).includes(steer));
	},
	workFolder(header) {
		try {
			const value: unknown = JSON.parse(header.split("\n")[0] ?? "");
			const cwd = typeof value === "object" && value !== null && "cwd" in value ? value.cwd : undefined;
			return typeof cwd === "string" && cwd !== "" ? cwd : undefined;
		} catch {
			return undefined;
		}
	},
};
