import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { Message } from "@earendil-works/pi-ai";
import type { ConversationId } from "@earendil-works/pi-durable";
import { ATTENTION_ITEM_KIND, type AttentionItem } from "../attention_notification/attention_item.ts";
import { AUTHORIZATION_RECORD_KIND, type AuthorizationRecord } from "../steer_delivery/authorization_record.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { liveValues } from "../waiting_work_report/waiting_work_report.ts";
import { earlierCuts, entriesAbout } from "./earlier_entries.ts";
import { leadThreadEntries, type ThreadFields } from "./lead_thread_entries.ts";

/** One entry of a conversation. `n` counts from 1 in the order of the entries, and `time` is ms since the epoch. */
export type ConversationEntry = ThreadFields & { n: number; kind: string; role?: string; tool?: string; text: string; time: number };

/** One conversation of the store. `entries` counts the entries that `conversationEntries` gives. */
export type ConversationSummary = { id: string; kind: "orchestrator" | "team-lead"; title: string; entries: number };

/**
 * An entry before it has a number. `childId` names the team lead that the entry is about, when it is about one. `callId` is that of its
 * tool call, and `steerId` that of the steer that a thread message is.
 */
type Raw = Omit<ConversationEntry, "n"> & { childId?: string; callId?: string; steerId?: string };

const ORCHESTRATOR_TITLE = "Orchestrator";

const textOf = (content: Message["content"]): string =>
	typeof content === "string" ? content : content.map((block) => (block.type === "text" ? block.text : "")).join("");

/** The entries of one Durable message of the orchestrator. */
function entriesOfMessage(message: Message): Raw[] {
	const time = message.timestamp ?? 0;
	if (message.role === "user") return [{ kind: "input", role: "user", text: textOf(message.content), time }];
	if (message.role === "toolResult") return [{ kind: "tool-result", role: "toolResult", tool: message.toolName, text: textOf(message.content), time, callId: message.toolCallId }];
	if (message.role !== "assistant") return [];
	return message.content.flatMap((block): Raw[] => {
		if (block.type === "text") return block.text.trim() === "" ? [] : [{ kind: "assistant", role: "assistant", text: block.text, time }];
		if (block.type !== "toolCall") return [];
		return [{ kind: "tool-call", role: "assistant", tool: block.name, text: JSON.stringify(block.arguments), time, callId: block.id }];
	});
}

/**
 * The entries of the Durable messages of the orchestrator, in the order of the conversation, and of each lead from before the lead threads
 * the entries about it up to its cut.
 */
async function messageEntries(host: OversightHost): Promise<{ all: Raw[]; earlierOf(childId: string): Raw[] }> {
	const conversation = await host.harness.conversation(Number(host.orchestratorId) as ConversationId, BACKGROUND_CONTEXT);
	const context = await conversation?.context(BACKGROUND_CONTEXT);
	const cuts = await earlierCuts(host.harness);
	const earlierOf = (childId: string) => {
		const cut = cuts[childId];
		if (context === undefined || cut === undefined) return [];
		const messages = context.entries.flatMap((entry, at) => (entry.id <= cut ? (context.contributions[at] ?? []) : []));
		return entriesAbout(messages.flatMap(entriesOfMessage), childId, host.leadName(childId));
	};
	return { all: (context?.messages ?? []).flatMap(entriesOfMessage), earlierOf };
}

/** The gate entry and the authorization entry of one record that the gate allowed. */
function authorizationEntries(record: AuthorizationRecord): Raw[] {
	const base = { childId: record.childId, time: record.at };
	return [
		{ ...base, kind: "gate", text: `ALLOW ${record.ruleId}` },
		{ ...base, kind: "authorization", text: `action ${record.actionHash}, rule ${record.ruleId}, ${record.sentAt === null ? "pending" : "sent"}` },
	];
}

/** The gate entry and the attention entry of one open item that the gate asked or denied. */
function attentionEntries(item: AttentionItem): Raw[] {
	const base = { childId: item.childId, time: item.time ?? 0 };
	return [
		{ ...base, kind: "gate", text: `${item.verdict} ${item.ruleId}` },
		{ ...base, kind: "attention", text: item.text ?? `${item.verdict} ${item.ruleId}` },
	];
}

/** The gate, authorization, and attention entries of every team lead, and the steers that no lead got yet, from the documents of the store. */
function recordEntries(storeFile: string): { entries: Raw[]; unsent: Set<string | undefined> } {
	const documents = liveValues(storeFile, [AUTHORIZATION_RECORD_KIND, ATTENTION_ITEM_KIND]);
	const records = (documents.get(AUTHORIZATION_RECORD_KIND) ?? []) as AuthorizationRecord[];
	const items = (documents.get(ATTENTION_ITEM_KIND) ?? []) as AttentionItem[];
	const unsent = new Set(records.filter((record) => record.sentAt === null).map((record) => record.steerId));
	return { entries: [...records.flatMap(authorizationEntries), ...items.flatMap(attentionEntries)], unsent };
}

/** Entries in the order of `time`. Of two that share a time, the earlier one of `entries` stays first. */
const byTime = (entries: Raw[]) => entries.sort((a, b) => a.time - b.time);

const numbered = (entries: Raw[]): ConversationEntry[] =>
	entries.map(({ childId: _childId, callId: _callId, steerId: _steerId, ...entry }, at) => ({ n: at + 1, ...entry }));

const withState = (entry: Raw, unsent: Set<string | undefined>): Raw =>
	entry.steerId !== undefined && unsent.has(entry.steerId) ? { ...entry, state: "not sent" } : entry;

/** The summaries of the conversations of the host, and the entries of each by id. */
export type Conversations = { summaries: ConversationSummary[]; entries: Map<string, ConversationEntry[]> };

/**
 * The conversations of the host, and the entries of each by id: the orchestrator first, then each team lead that the host started, in start order. A team lead conversation
 * holds its lead thread, its earlier entries when it is from before the lead threads, and the gate decisions, the authorization records, and the attention items of its childId. The store is read, never written.
 */
export async function readConversations(host: OversightHost, storeFile: string): Promise<Conversations> {
	// The threads before the records: a steer has its record before its post, so no post in them lacks one.
	const threads = await leadThreadEntries(host);
	const messages = await messageEntries(host);
	const records = recordEntries(storeFile);
	const orchestrator = byTime([...messages.all, ...records.entries]);
	const entries = new Map<string, ConversationEntry[]>([[host.orchestratorId, numbered(orchestrator)]]);
	const summaries: ConversationSummary[] = [{ id: host.orchestratorId, kind: "orchestrator", title: ORCHESTRATOR_TITLE, entries: orchestrator.length }];
	for (const lead of host.teamLeads()) {
		const thread = (threads.get(lead.childId) ?? []).map((entry) => withState(entry, records.unsent));
		const own = numbered(byTime([...messages.earlierOf(lead.childId), ...thread, ...records.entries.filter((entry) => entry.childId === lead.childId)]));
		entries.set(lead.childId, own);
		summaries.push({ id: lead.childId, kind: "team-lead", title: lead.task, entries: own.length });
	}
	return { summaries, entries };
}
