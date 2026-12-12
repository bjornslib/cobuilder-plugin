// Reads the team-lead stops of one Pi session file: an assistant turn that ends the run and asks the engineer something.
// The reference answer of a stop is the engineer's own next message in the same session.

/** One line of a Pi session file, as far as this module reads it. */
export type SessionEntry = {
	type?: string;
	id?: string;
	parentId?: string | null;
	name?: string;
	message?: { role?: string; content?: unknown; stopReason?: string };
};

/** A team-lead stop that has an engineer's next message. */
export type LeadStop = { leafId: string; question: string; lastResponse: string; reference: string };

export type StopReport = { stops: LeadStop[]; skipped: Record<string, number> };

/** The longest next message that still counts as an answer. A longer one is a new task or a pasted document. */
const MAX_REFERENCE_CHARS = 2000;
/** The most characters of a last response that the set keeps. The tail is kept, because the question sits there. */
const MAX_RESPONSE_CHARS = 8000;
const MAX_QUESTION_CHARS = 800;
/** How many non-message entries (a session name, a compaction, a model change) may sit between a stop and the next message. */
const MAX_GAP_DEPTH = 6;

const QUESTION_MARK = /\?(?:\s|$|["')*_`\]])/;
const WAITING_PHRASE = /\b(let me know|awaiting your|waiting (for|on) you|your (call|decision|go-ahead|approval|choice)|say the word|tell me (which|how|when|whether))\b/i;
const SUBAGENT_NAME = /^[\w-]+#[0-9a-f]{6,}$/;
const AUTOMATED_PROMPT = /^(# Task:|You are (the|a|an|implementing|impl)\b|Workflow:|\[(cobuilder|DSPY|Agent|Guardian)[^\]]*\])/;
const SLASH_COMMAND = /^\/[a-z][\w:-]*(\s|$)/i;

function textOf(content: unknown): string {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content.map((block: { type?: string; text?: string }) => (block.type === "text" ? (block.text ?? "") : "")).join("\n");
}

const tail = (text: string, limit: number): string => (text.length > limit ? `…${text.slice(text.length - limit)}` : text);

const asksEngineer = (paragraph: string): boolean => QUESTION_MARK.test(paragraph) || WAITING_PHRASE.test(paragraph);

/** The last paragraph that asks, or the last paragraph when none does. */
function questionOf(response: string): string {
	const paragraphs = response.split(/\n\s*\n/).map((paragraph) => paragraph.trim()).filter((paragraph) => paragraph !== "");
	const asking = paragraphs.findLast(asksEngineer) ?? paragraphs.at(-1) ?? "";
	return tail(asking, MAX_QUESTION_CHARS);
}

/** True when the session is a subagent run or an orchestrated run, so that its user messages are prompts and not the engineer. */
export function sessionIsAutomated(entries: SessionEntry[]): boolean {
	if (entries.some((entry) => entry.type === "session_info" && SUBAGENT_NAME.test(entry.name ?? ""))) return true;
	const first = entries.find((entry) => entry.type === "message" && entry.message?.role === "user");
	return AUTOMATED_PROMPT.test(textOf(first?.message?.content).trimStart());
}

/** The first user message below a stop, reached through non-message entries only. A stop that the agent continues has none. */
function nextUserMessage(stop: SessionEntry, children: Map<string, SessionEntry[]>): SessionEntry | undefined {
	let level = children.get(stop.id ?? "") ?? [];
	for (let depth = 0; depth < MAX_GAP_DEPTH && level.length > 0; depth++) {
		const user = level.find((entry) => entry.type === "message" && entry.message?.role === "user");
		if (user !== undefined) return user;
		level = level.filter((entry) => entry.type !== "message").flatMap((entry) => children.get(entry.id ?? "") ?? []);
	}
	return undefined;
}

function whyNotAnswer(reference: string): string | null {
	if (reference === "") return "next_message_empty";
	if (AUTOMATED_PROMPT.test(reference)) return "next_message_automated";
	if (SLASH_COMMAND.test(reference)) return "next_message_slash_command";
	if (reference.length > MAX_REFERENCE_CHARS) return "next_message_too_long";
	return null;
}

/** Every stop of the session that asks the engineer something and that the engineer answers next. `skipped` counts the other stops by reason. */
export function stopsOf(entries: SessionEntry[]): StopReport {
	const children = new Map<string, SessionEntry[]>();
	for (const entry of entries) children.set(entry.parentId ?? "", [...(children.get(entry.parentId ?? "") ?? []), entry]);
	const stops: LeadStop[] = [];
	const skipped: Record<string, number> = {};
	const skip = (reason: string): void => {
		skipped[reason] = (skipped[reason] ?? 0) + 1;
	};
	entries.forEach((entry) => {
		if (entry.type !== "message" || entry.message?.role !== "assistant" || entry.message.stopReason !== "stop" || entry.id === undefined) return;
		const lastResponse = textOf(entry.message.content).trim();
		if (lastResponse === "") return skip("no_response_text");
		if (!asksEngineer(lastResponse.slice(-600))) return skip("not_a_question");
		const next = nextUserMessage(entry, children);
		if (next === undefined) return skip("no_next_user_message");
		const reference = textOf(next.message?.content).trim();
		const reason = whyNotAnswer(reference);
		if (reason !== null) return skip(reason);
		stops.push({ leafId: entry.id, question: questionOf(lastResponse), lastResponse: tail(lastResponse, MAX_RESPONSE_CHARS), reference });
	});
	return { stops, skipped };
}
