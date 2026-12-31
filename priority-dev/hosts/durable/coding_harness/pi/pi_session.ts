import type { ProviderFailure, ProviderFailureKind, SessionEntry, SessionReader } from "../coding_harness.ts";

type Message = { role?: string; content?: unknown; toolName?: unknown; timestamp?: unknown; stopReason?: string; errorMessage?: unknown };
type Entry = { id?: string; type?: string; timestamp?: unknown; message?: Message | null };
type Part = Omit<SessionEntry, "n" | "time">;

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
	const blocks: ({ type?: string; text?: unknown } | null)[] = content;
	return blocks.flatMap((block) => (block?.type === "text" && typeof block.text === "string" ? [block.text] : [])).join("\n");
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

const named = (name: unknown) => (typeof name === "string" ? { tool: name } : {});

/** The text blocks and the tool calls of an assistant message, in their order. Thinking gives no part. */
function assistantParts(content: unknown): Part[] {
	const blocks: unknown[] = Array.isArray(content) ? content : [{ type: "text", text: content }];
	return blocks.flatMap((value): Part[] => {
		const block = value as { type?: string; text?: unknown; name?: unknown; arguments?: unknown } | null;
		if (block?.type === "toolCall") return [{ kind: "tool-call", ...named(block.name), text: JSON.stringify(block.arguments) ?? "" }];
		return block?.type === "text" && typeof block.text === "string" ? [{ kind: "assistant", text: block.text }] : [];
	});
}

function partsOf(message: Message): Part[] {
	if (message.role === "assistant") return assistantParts(message.content);
	if (message.role === "toolResult") return [{ kind: "tool-result", ...named(message.toolName), text: messageText(message.content) }];
	const text = message.role === "user" ? messageText(message.content) : "";
	return text === "" ? [] : [{ kind: "input", text }];
}

function timeOf(entry: Entry): number {
	const time = entry.message?.timestamp;
	return typeof time === "number" && Number.isFinite(time) ? time : Date.parse(String(entry.timestamp)) || 0;
}

/** A finished answer of the assistant. A tool call waits for its result, and an aborted answer was not finished. */
const isSettled = (message: Entry["message"]) => message?.role === "assistant" && message.stopReason !== "toolUse" && message.stopReason !== "aborted";

// The first match decides. OpenAI answers an empty account with a 429, so the credit words come before the status codes. Pi starts the text of an HTTP error with its status.
const FAILURE_KINDS: [RegExp, ProviderFailureKind][] = [
	[/^402\b|insufficient[ _](credits?|quota|funds|balance)|exceeded your current quota/i, "no credit"],
	[/^40[13]\b|invalid api key|no auth credentials/i, "key refused"],
	[/^429\b|too many requests|rate.?limit/i, "rate limit"],
	[/^5\d\d\b|overloaded|fetch failed|connection error|timed? ?out|ECONN|ENOTFOUND|socket hang up/i, "unavailable"],
];

function providerFailureOf(entries: Entry[]): ProviderFailure | undefined {
	const newest = entries.findLast((entry) => entry.type === "message")?.message;
	if (newest?.role !== "assistant" || newest.stopReason !== "error") return undefined;
	const message = typeof newest.errorMessage === "string" && newest.errorMessage !== "" ? newest.errorMessage : "The provider gave no message.";
	return { kind: FAILURE_KINDS.find(([pattern]) => pattern.test(message))?.[1] ?? "other", message };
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
	providerFailure(text) {
		return providerFailureOf(entriesOf(text));
	},
	entries(text, fromLine) {
		const complete = text.split("\n").slice(0, -1);
		const parts = entriesOf(complete.slice(fromLine).join("\n")).flatMap((entry) => {
			if (entry.type !== "message" || typeof entry.message !== "object" || entry.message === null) return [];
			const time = timeOf(entry);
			return partsOf(entry.message).map((part) => ({ ...part, time }));
		});
		return { entries: parts.map((part, at) => ({ n: at + 1, ...part })), lines: complete.length };
	},
	holdsSteer(text, mark) {
		return entriesOf(text).some((entry) => entry.type === "message" && entry.message?.role === "user" && messageText(entry.message.content).includes(mark));
	},
	resumeStateOf(text, savedLeafId) {
		const entries = entriesOf(text);
		const newest = entries.findLastIndex((entry) => entry.type === "message");
		const saved = savedLeafId === undefined ? -1 : entries.findIndex((entry) => entry.id === savedLeafId);
		// A file without the saved leaf lost writes, so nothing in it is after that stop.
		const lost = savedLeafId !== undefined && saved === -1;
		if (lost || newest === -1 || newest <= saved) return { state: "same" };
		const { id, message } = entries[newest]!;
		return { state: isSettled(message) ? "settled" : "cut off", messageId: id };
	},
};
