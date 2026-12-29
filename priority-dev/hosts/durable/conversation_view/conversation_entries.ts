import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { Message } from "@earendil-works/pi-ai";
import type { ConversationId } from "@earendil-works/pi-durable";
import { ATTENTION_ITEM_KIND, type AttentionItem } from "../attention_notification/attention_item.ts";
import { AUTHORIZATION_RECORD_KIND, type AuthorizationRecord } from "../steer_delivery/authorization_record.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { liveValues } from "../waiting_work_report/waiting_work_report.ts";
import { leadThreadEntries, type ThreadFields } from "./lead_thread_entries.ts";

/** One entry of a conversation. `n` counts from 1 in the order of the entries, and `time` is ms since the epoch. */
export type ConversationEntry = ThreadFields & { n: number; kind: string; role?: string; tool?: string; text: string; time: number };

/** One conversation of the store. `entries` counts the entries that `conversationEntries` gives. */
export type ConversationSummary = { id: string; kind: "orchestrator" | "team-lead"; title: string; entries: number };

/** An entry before it has a number. `childId` names the team lead that the entry is about, when it is about one. */
type Raw = Omit<ConversationEntry, "n"> & { childId?: string };

const ORCHESTRATOR_TITLE = "Orchestrator";

const textOf = (content: Message["content"]): string =>
	typeof content === "string" ? content : content.map((block) => (block.type === "text" ? block.text : "")).join("");

/** The entries of the Durable messages of the orchestrator, in the order of the conversation. */
async function messageEntries(host: OversightHost): Promise<Raw[]> {
	const conversation = await host.harness.conversation(Number(host.orchestratorId) as ConversationId, BACKGROUND_CONTEXT);
	const messages = (await conversation?.context(BACKGROUND_CONTEXT))?.messages ?? [];
	return messages.flatMap((message): Raw[] => {
		const time = message.timestamp ?? 0;
		if (message.role === "user") return [{ kind: "input", role: "user", text: textOf(message.content), time }];
		if (message.role === "toolResult") return [{ kind: "tool-result", role: "toolResult", tool: message.toolName, text: textOf(message.content), time }];
		if (message.role !== "assistant") return [];
		return message.content.flatMap((block): Raw[] => {
			if (block.type === "text") return block.text.trim() === "" ? [] : [{ kind: "assistant", role: "assistant", text: block.text, time }];
			if (block.type !== "toolCall") return [];
			return [{ kind: "tool-call", role: "assistant", tool: block.name, text: JSON.stringify(block.arguments), time }];
		});
	});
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

/** The gate, authorization, and attention entries of every team lead, from the documents of the store. */
function recordEntries(storeFile: string): Raw[] {
	const documents = liveValues(storeFile, [AUTHORIZATION_RECORD_KIND, ATTENTION_ITEM_KIND]);
	const records = (documents.get(AUTHORIZATION_RECORD_KIND) ?? []) as AuthorizationRecord[];
	const items = (documents.get(ATTENTION_ITEM_KIND) ?? []) as AttentionItem[];
	return [...records.flatMap(authorizationEntries), ...items.flatMap(attentionEntries)];
}

/** Entries in the order of `time`. Of two that share a time, the earlier one of `entries` stays first. */
const byTime = (entries: Raw[]) => entries.sort((a, b) => a.time - b.time);

const numbered = (entries: Raw[]): ConversationEntry[] =>
	entries.map(({ childId: _childId, ...entry }, at) => ({ n: at + 1, ...entry }));

/** The summaries of the conversations of the host, and the entries of each by id. */
export type Conversations = { summaries: ConversationSummary[]; entries: Map<string, ConversationEntry[]> };

/**
 * The conversations of the host, and the entries of each by id: the orchestrator first, then each team lead that the host started, in start order. A team lead conversation
 * holds its lead thread, and the gate decisions, the authorization records, and the attention items of its childId. The store is read, never written.
 */
export async function readConversations(host: OversightHost, storeFile: string): Promise<Conversations> {
	const records = recordEntries(storeFile);
	const orchestrator = byTime([...(await messageEntries(host)), ...records]);
	const threads = await leadThreadEntries(host);
	const entries = new Map<string, ConversationEntry[]>([[host.orchestratorId, numbered(orchestrator)]]);
	const summaries: ConversationSummary[] = [{ id: host.orchestratorId, kind: "orchestrator", title: ORCHESTRATOR_TITLE, entries: orchestrator.length }];
	for (const lead of host.teamLeads()) {
		const own = numbered(byTime([...(threads.get(lead.childId) ?? []), ...records.filter((entry) => entry.childId === lead.childId)]));
		entries.set(lead.childId, own);
		summaries.push({ id: lead.childId, kind: "team-lead", title: lead.task, entries: own.length });
	}
	return { summaries, entries };
}
