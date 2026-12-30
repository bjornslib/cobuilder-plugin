import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { Message } from "@earendil-works/pi-ai";
import { AssistantEntry, type Conversation, type ConversationId, type Cursor, type EntryId, type EntryRecord, type Harness, UserEntry } from "@earendil-works/pi-durable";
import { isEscalation } from "../attention_notification/open_ask.ts";
import { TELEGRAM_INTRO } from "../engineer_channels/telegram_channel.ts";
import { inputMessage } from "../engineer_channels/web_page_state.ts";
import { isSentByEngineer } from "../engineer_channels/engineer_input.ts";

/**
 * One message to the engineer. `about` is the id of the team lead that the message is about, `from` the request id of the Telegram input of a
 * grant item, and `chat` the one chat of an answer to a Telegram input.
 */
export type EngineerMessage = { kind: "orchestrator-to-engineer" | "attention"; text: string; about?: string; from?: string; chat?: number };

/** One orchestrator message to the engineer, the id of its entry as `key`, and `turn`, the id of the input entry that its answer belongs to. */
export type EntryMessage = { key: string; turn: number; message: EngineerMessage };

/** How many entries one page of a read holds. */
const PAGE = 200;

const contentText = (content: Message["content"] | undefined): string =>
	typeof content === "string" ? content : (content ?? []).map((block) => (block.type === "text" ? block.text : "")).join("");

/** The entries of `conversation` from `min` to `max` (default the newest), oldest first. */
export async function entriesOf(conversation: Conversation, min: number, max?: number): Promise<EntryRecord[]> {
	const query = { minEntryId: min as EntryId, ...(max === undefined ? {} : { maxEntryId: max as EntryId }), order: "ascending" as const };
	const entries: EntryRecord[] = [];
	let cursor: Cursor | undefined;
	do {
		const page = await conversation.entries(query, PAGE, cursor, BACKGROUND_CONTEXT);
		entries.push(...page.items);
		cursor = page.next;
	} while (cursor !== undefined);
	return entries;
}

/** The id of the newest entry of `conversation`, 0 for none. */
export async function newestOf(conversation: Conversation): Promise<number> {
	const newest = await conversation.entries({}, 1, undefined, BACKGROUND_CONTEXT);
	return Number(newest.items[0]?.id ?? 0);
}

const orchestratorConversation = (harness: Harness, orchestratorId: string) => harness.conversation(Number(orchestratorId) as ConversationId, BACKGROUND_CONTEXT);

/** The entries of the orchestrator conversation from `min` to `max` (default the newest), oldest first. */
export async function readEntries(harness: Harness, orchestratorId: string, min: number, max?: number): Promise<EntryRecord[]> {
	const conversation = await orchestratorConversation(harness, orchestratorId);
	if (conversation === undefined) throw new Error(`No orchestrator conversation ${orchestratorId}`);
	return entriesOf(conversation, min, max);
}

/** The id of the newest entry of the orchestrator conversation, 0 for none. */
export async function newestEntry(harness: Harness, orchestratorId: string): Promise<number> {
	const conversation = await orchestratorConversation(harness, orchestratorId);
	return conversation === undefined ? 0 : newestOf(conversation);
}

const isInput = (entry: EntryRecord) => UserEntry.is(entry) || isSentByEngineer(entry);

type Turn = { start: number; input: string; telegram: boolean; about?: string; from?: string };

/** The request id of the Telegram message of an input entry. */
const telegramRequestOf = (entry: EntryRecord) => (entry.data as { telegram?: string } | undefined)?.telegram;

/** The turn that an input entry opens: a Telegram input has its answer sent by the gateway, and a stop or a web answer about a team lead names it. */
function turnOf(entry: EntryRecord): Turn {
	const input = contentText(entry.model?.[0]?.content);
	const turn = { start: Number(entry.id), input };
	const from = telegramRequestOf(entry);
	if (input.startsWith(TELEGRAM_INTRO)) return { ...turn, telegram: true, ...(from === undefined ? {} : { from }) };
	const about = inputMessage(input, 0).about;
	return { ...turn, telegram: false, ...(about === undefined ? {} : { about }) };
}

const assistantText = (entry: EntryRecord) =>
	(entry.model ?? [])
		.flatMap((message) => (message.role === "assistant" ? message.content.map((block) => (block.type === "text" ? block.text : "")) : []))
		.join("")
		.trim();

/** True for an assistant entry that calls tools: its run goes on, so an input that follows joins that run. A reply can stop for a tool use and call no tool, and its run ends. */
const runsOn = (entry: EntryRecord) =>
	(entry.model ?? []).some((message) => message.role === "assistant" && message.stopReason === "toolUse" && message.content.some((block) => block.type === "toolCall"));

/**
 * The text of the answer at the entry `answer`, and `end`, the last entry of its turn. A run that the refused call guard ends has a tool call as
 * its answer, so the text also takes each later assistant entry before the next input: the note of the guard.
 */
export async function answerText(harness: Harness, orchestratorId: string, answer: number): Promise<{ text: string; end: number }> {
	const later = await readEntries(harness, orchestratorId, answer);
	const next = later.findIndex(isInput);
	const turn = next === -1 ? later : later.slice(0, next);
	return { text: turn.map(assistantText).filter((text) => text !== "").join("\n\n"), end: Number(turn.at(-1)?.id ?? answer) };
}

/** One answer of the orchestrator: the id of its entry as `key`, its text, and the turn of the input that it replies to. */
export type OrchestratorAnswer = { key: string; turn: number; text: string; input: string; telegram: boolean; about?: string; from?: string };

/**
 * The answers of the orchestrator in `entries` (oldest first), and `resume`, the id of the input entry of the last turn.
 * An input that joins the run of a Telegram input (a board notice during its tool calls) has no answer of its own, so the turn stays that of the
 * Telegram input.
 */
export function answersIn(entries: readonly EntryRecord[]): { answers: OrchestratorAnswer[]; resume: number } {
	const answers: OrchestratorAnswer[] = [];
	let turn: Turn = { start: Number(entries[0]?.id ?? 0), input: "", telegram: false };
	let running = false;
	for (const entry of entries) {
		if (isInput(entry) && !(running && turn.telegram)) turn = turnOf(entry);
		if (!AssistantEntry.is(entry)) continue;
		running = runsOn(entry);
		const text = assistantText(entry);
		if (text === "") continue;
		const { start, ...rest } = turn;
		answers.push({ key: String(entry.id), turn: start, text, ...rest });
	}
	return { answers, resume: turn.start };
}

/**
 * The orchestrator messages to the engineer in `entries`, and `resume` as in `answersIn`. A message is the text of an assistant entry, and it is
 * about the team lead that its input is about. The answer to a Telegram input is not one, because the gateway sends it, and neither is an
 * escalation after the entry `askedAfter`, because its question item sends it. An older one has no item, so it is a message.
 */
export function engineerMessages(entries: readonly EntryRecord[], askedAfter = 0): { messages: EntryMessage[]; resume: number } {
	const { answers, resume } = answersIn(entries);
	const messages = answers
		.filter((answer) => !answer.telegram && !(isEscalation(answer.text) && Number(answer.key) > askedAfter))
		.map(({ key, turn, text, about }): EntryMessage => ({ key, turn, message: { kind: "orchestrator-to-engineer", text, ...(about === undefined ? {} : { about }) } }));
	return { messages, resume };
}
