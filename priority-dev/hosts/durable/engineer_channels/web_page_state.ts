import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { Message } from "@earendil-works/pi-ai";
import type { ConversationId } from "@earendil-works/pi-durable";
import type { CheckReport } from "../done_check/done_check.ts";
import { costTargetOf, goalSpend } from "../cost_target/goal_spend.ts";
import { isGoalStopped } from "../cost_target/stop_at_target.ts";
import type { AttentionItem } from "../attention_notification/attention_item.ts";
import { openOrchestratorRecords, ownerName } from "../orchestrator_registry/orchestrator_records.ts";
import { cardHash, cardSecrets, openStartCards, type StartCard } from "../orchestrator_start/start_card.ts";
import type { AnswerSwitch, PolicySource } from "../policy_source/policy_source.ts";
import { redactStrings } from "../secret_sharing/secret_redaction.ts";
import type { OversightHost, StartedTeamLead } from "../team_lead_oversight/oversight_host.ts";
import { STEER_RESULT } from "../steer_delivery/steer_tool.ts";
import { LATE_READING_ROW } from "../stop_delivery/team_lead_data_quote.ts";
import { teamLeadStatus } from "../team_lead_registry/team_lead_status.ts";
import type { ReadState } from "../waiting_lead/waiting_state.ts";
import { waitingWorkReport } from "../waiting_work_report/waiting_work_report.ts";
import { ENGINEER_INPUT } from "./engineer_input.ts";
import { type PageSettings, settingsState, type StateSettings } from "./web_settings.ts";

/**
 * One message of the orchestrator conversation. `kind` is "engineer", "team-lead" (a stop of a team lead), "orchestrator-to-engineer",
 * "orchestrator-to-team-lead" (a steer that the orchestrator asked for), "reading" (the reading of an earlier stop, which the page does not
 * show as a message), or "host" (another host input). `time` is ms since the epoch.
 */
export type StateMessage = { kind: string; sender: string; time: number; text: string; about?: string };

/**
 * `lastStopAt` is null and `reading` absent before the first stop of the team lead. `turnRunning` is true while a turn of it runs, also one that a later steer started.
 * `check` is the state of the done check of a job with a `Check:` line.
 * `line` is the first line of its newest text. `contextPercent` and `cost` are the figures of its newest stop, and null when unknown.
 */
export type StateTeamLead = { id: string; owner: string; task: string; status: string; since: number | null; line?: string; contextPercent: number | null; cost: number | null; lastActivity: number | null; openItems: number; lastStopAt: number | null; turnRunning: boolean; reading?: ReadState; check?: CheckReport };

/** An open attention item, with the owner, the text, the reason, the number, and the time always set. A held board post has no `childId`, and neither has a grant item or a question for no team lead. */
export type StateAttention = Required<Omit<AttentionItem, "childId" | "kind" | "label" | "grant" | "from" | "inReply" | "orchestratorId">> & Pick<AttentionItem, "childId" | "kind" | "label" | "grant" | "from" | "inReply" | "orchestratorId"> & { owner: string };

/** An open orchestrator shown on the page (chief or confirmed co-orchestrator). */
export type StateOrchestrator = { id: string; name: string; goal?: string };

/** An open start card waiting for engineer confirmation on the page, with its hash and derived secret names. */
export type StateStartCard = StartCard & { hash: string; derivedSecrets: string[] };

/** The JSON of `GET /api/state`. `answerSwitch` is the state of the rule orchestrator-reply in the policy file, when the host has one. */
export type WebPageState = { messages: StateMessage[]; teamLeads: StateTeamLead[]; attention: StateAttention[]; orchestrators: StateOrchestrator[]; startCards: StateStartCard[]; budget: number | null; spend: number; uncounted: string[]; unknownPriceModels: string[]; stoppedAtCostTarget: boolean; answerSwitch?: AnswerSwitch; settings?: StateSettings };

const TEAM_LEAD_DATA = /^<team-lead-data childId="([^"]*)">[\s\S]*?\nlastResponse:\n([\s\S]*)\n<\/team-lead-data>$/;

const LATE_READING = new RegExp(`^<team-lead-data childId="([^"]*)">\\n${LATE_READING_ROW}\\n`);

export const unescapeData = (text: string) => text.replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");

const textOf = (content: Message["content"]): string =>
	typeof content === "string" ? content : content.map((block) => (block.type === "text" ? block.text : "")).join("");

/** The page messages of one host input: a web answer, a stop of a team lead, or another input. */
export function inputMessage(text: string, time: number): StateMessage {
	const answer = ENGINEER_INPUT.exec(text);
	if (answer !== null) return { kind: "engineer", sender: "you", time, text: answer[2] as string, ...(answer[1] === undefined ? {} : { about: answer[1] }) };
	const stop = TEAM_LEAD_DATA.exec(text);
	if (stop !== null) {
		const childId = unescapeData(stop[1] as string);
		return { kind: "team-lead", sender: childId, time, text: unescapeData(stop[2] as string), about: childId };
	}
	const late = LATE_READING.exec(text);
	if (late !== null) {
		const childId = unescapeData(late[1] as string);
		return { kind: "reading", sender: childId, time, text, about: childId };
	}
	return { kind: "host", sender: "host", time, text };
}

/** The id of each team lead by its name, for a steer that names a lead. */
export const leadIdsByName = (host: OversightHost) => new Map(host.teamLeads().map((lead) => [host.leadName(lead.childId), lead.childId]));

/** The page messages of one answer of the orchestrator: each steer that went to the team lead, then its text. A blocked steer shows as an item instead. */
function answerMessages(message: Extract<Message, { role: "assistant" }>, sentCalls: Set<string>, leadIds: ReturnType<typeof leadIdsByName>): StateMessage[] {
	const time = message.timestamp;
	const steers = message.content.flatMap((block) => {
		if (block.type !== "toolCall" || block.name !== "steer_team_lead" || !sentCalls.has(block.id)) return [];
		const args = block.arguments as { childId?: string; text?: string };
		return [{ kind: "orchestrator-to-team-lead", sender: `orchestrator → ${args.childId ?? "?"}`, time, text: args.text ?? "", ...(args.childId === undefined ? {} : { about: leadIds.get(args.childId) ?? args.childId }) }];
	});
	const said = textOf(message.content);
	return said.trim() === "" ? steers : [...steers, { kind: "orchestrator-to-engineer", sender: "orchestrator → you", time, text: said }];
}

async function conversationMessages(host: OversightHost): Promise<StateMessage[]> {
	const conversation = await host.harness.conversation(Number(host.orchestratorId) as ConversationId, BACKGROUND_CONTEXT);
	const messages = (await conversation?.context(BACKGROUND_CONTEXT))?.messages ?? [];
	const sentCalls = new Set(messages.flatMap((message) => (message.role === "toolResult" && textOf(message.content) === STEER_RESULT.sent ? [message.toolCallId] : [])));
	const leadIds = leadIdsByName(host);
	return messages.flatMap((message): StateMessage[] => {
		if (message.role === "user") {
			const input = inputMessage(textOf(message.content), message.timestamp ?? 0);
			return input.kind === "reading" ? [] : [input];
		}
		return message.role === "assistant" ? answerMessages(message, sentCalls, leadIds) : [];
	});
}

const LINE_LIMIT = 160;

/** Redacted before the cut, so the cut cannot leave a part of a secret. */
function teamLeadOf(lead: StartedTeamLead, owner: string, openItems: number, redact: (text: string) => string): StateTeamLead {
	const unread = lead.reading?.state === "not read" ? lead.reading : undefined;
	const { status, since } = teamLeadStatus({ activity: lead.activity, stopAt: lead.lastStopAt, stopFailed: unread !== undefined, providerFailed: unread?.provider !== undefined, done: lead.newest?.reading.result?.status === "done" });
	const line = redact(lead.activity?.text ?? lead.newest?.lastResponse ?? "").split("\n", 1)[0]!.slice(0, LINE_LIMIT);
	return {
		id: lead.childId,
		owner,
		task: lead.task,
		status,
		since,
		...(line === "" ? {} : { line }),
		contextPercent: lead.figures?.percent ?? null,
		cost: lead.figures?.cost ?? null,
		lastActivity: lead.lastStopAt ?? lead.startedAt,
		openItems,
		lastStopAt: lead.lastStopAt ?? null,
		turnRunning: lead.turnRunning === true,
		...(lead.reading === undefined ? {} : { reading: lead.reading }),
		...(lead.check === undefined ? {} : { check: lead.check }),
	};
}

/** What the page shows: the orchestrator conversation, the team leads that the host started, the open attention items of the store, the goal budget and spend, the answer switch, and the settings. Each text goes through `host.redact`. */
export async function webPageState(host: OversightHost, storeFile: string, policy?: PolicySource, settings?: PageSettings): Promise<WebPageState> {
	const [records, openCards] = await Promise.all([
		openOrchestratorRecords(host.harness, host.orchestratorId),
		openStartCards(host.harness),
	]);
	const orchestrators: StateOrchestrator[] = [
		{ id: host.orchestratorId, name: "chief" },
		...records.map((record) => ({ id: record.orchestratorId, name: record.name, goal: record.goal })),
	];
	const names = new Map(orchestrators.map(({ id, name }) => [id, name]));
	const startCards: StateStartCard[] = openCards.map(({ state: _state, createdAt: _createdAt, closedAt: _closedAt, ...card }) => ({
		...card,
		hash: cardHash(card),
		derivedSecrets: cardSecrets(card),
	}));
	const attention = (waitingWorkReport(storeFile).attention as AttentionItem[]).map(
		(item): StateAttention => ({ ...item, owner: ownerName(item, host.orchestratorId, names), text: item.text ?? "", reason: item.reason ?? "", number: item.number ?? 0, time: item.time ?? 0 }),
	);
	const goal = { orchestratorId: "root" };
	const [budget, goalTotals, explicitlyStopped] = await Promise.all([costTargetOf(host.harness, goal), goalSpend(host, storeFile, goal), isGoalStopped(host.harness, goal)]);
	const stoppedAtCostTarget =
		explicitlyStopped ||
		(budget !== null && (goalTotals.usd >= budget || goalTotals.unknownPriceModels.length > 0)) ||
		attention.some((item) => item.kind === "cost-target" && item.childId === undefined);
	const state: WebPageState = {
		messages: await conversationMessages(host),
		teamLeads: host.teamLeads().map((lead) => teamLeadOf(lead, ownerName(lead, host.orchestratorId, names), attention.filter((item) => item.childId === lead.childId).length, host.redact)),
		attention,
		orchestrators,
		startCards,
		budget,
		spend: goalTotals.usd,
		uncounted: goalTotals.uncounted,
		unknownPriceModels: goalTotals.unknownPriceModels,
		stoppedAtCostTarget,
		...(policy === undefined ? {} : { answerSwitch: policy.answerSwitch().state }),
		...(settings === undefined ? {} : { settings: settingsState(settings) }),
	};
	return redactStrings(host.redact, state);
}
