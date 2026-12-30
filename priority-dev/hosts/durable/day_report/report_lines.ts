import type { AttentionItem } from "../attention_notification/attention_item.ts";
import type { ClosedItem } from "../attention_notification/closed_item.ts";
import { type AuthorizationRecord, PRESS_RULE_ID } from "../steer_delivery/authorization_record.ts";
import type { BoardSend } from "../board_wake/board_sends.ts";
import type { SectionName } from "./day_report.ts";
import type { ReportLead } from "./report_sources.ts";

/** The record that a line comes from. */
export type ReportLink = { kind: "item" | "steer" | "stop" | "session" | "post"; childId?: string; number?: number; actionHash?: string };

export type ReportLine = { at: number | null; text: string; link?: ReportLink; sub?: string; warn?: string };

export type Records = {
	leads: ReportLead[];
	openItems: AttentionItem[];
	closedItems: ClosedItem[];
	steers: AuthorizationRecord[];
	boardSends: BoardSend[];
};

type Within = (time: number | null | undefined) => boolean;
type NameOf = (childId: string) => string;

const LOST = "Lost at a restart. It can be sent again.";

/** The host-local time of day, as HH:MM. */
export function clockOf(time: number): string {
	const date = new Date(time);
	return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

const numberOf = (item: AttentionItem) => (item.number === undefined ? "an item" : `#${item.number}`);
const textOf = (item: AttentionItem) => item.text ?? item.reason ?? item.ruleId;
const itemLink = ({ childId, number, actionHash }: AttentionItem): ReportLink => ({ kind: "item", childId, number, actionHash });

/** Whom a held record was for: a team lead, a new team lead, or the Agent board. */
function targetOf(item: AttentionItem, nameOf: NameOf): string {
	if (item.kind === "grant") return "Start of a team lead";
	return item.childId === undefined ? "Board post" : `To ${nameOf(item.childId)}`;
}

function needsYouLine(item: AttentionItem, nameOf: NameOf): ReportLine {
	let about = item.childId === undefined ? "" : `, ${nameOf(item.childId)}`;
	if (item.kind === "grant") about = ", start of a team lead";
	else if (item.kind === undefined && item.childId === undefined) about = ", board post";
	return { at: item.time ?? null, text: `${numberOf(item)}${about}: ${textOf(item)}`, link: itemLink(item) };
}

function steerLine(steer: AuthorizationRecord, nameOf: NameOf): ReportLine {
	const line: ReportLine = {
		at: steer.sentAt,
		text: `To ${nameOf(steer.childId)}: ${steer.text ?? "a steer with no stored text"}`,
		link: { kind: "steer", childId: steer.childId },
		sub: `Rule ${steer.ruleId}.`,
	};
	if (steer.lostAt !== undefined) line.warn = LOST;
	return line;
}

function boardLine({ at, kind, childId, text }: BoardSend, nameOf: NameOf): ReportLine {
	if (childId === undefined) return { at, text: `Board post: ${text}`, link: { kind: "post" } };
	return { at, text: `To ${nameOf(childId)}: ${text}`, link: { kind: kind === "board-steer" ? "steer" : "post", childId } };
}

const VERBS: Partial<Record<ClosedItem["reason"], string>> = { allowed: "Allowed", denied: "Denied", answered: "Answered", withdrawn: "Withdrew" };

const decisionLine = ({ item, reason, closedAt }: ClosedItem): ReportLine => ({
	at: closedAt,
	text: `${VERBS[reason] ?? `Closed (${reason})`} ${numberOf(item)}: ${textOf(item)}`,
	link: itemLink(item),
});

const isDone = (lead: ReportLead) => lead.newest?.reading.result?.status === "done";
const readAt = (lead: ReportLead) => (lead.newest === undefined ? undefined : Date.parse(lead.newest.reading.at));
const titleOf = (lead: ReportLead) => `${lead.name}: ${lead.task.replace(/\.\s*$/, "")}.`;

function ranLine(lead: ReportLead, within: Within): ReportLine {
	const at = within(lead.startedAt) ? lead.startedAt : (readAt(lead) as number);
	return { at, text: titleOf(lead), link: { kind: "session", childId: lead.childId } };
}

/** An open job says what it waits for: its oldest item, or its last stop. */
function openLine(lead: ReportLead, openItems: AttentionItem[]): ReportLine {
	const [oldest] = openItems.filter((item) => item.childId === lead.childId).sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
	if (oldest !== undefined) return { at: oldest.time ?? null, text: `${titleOf(lead)} Waits for ${numberOf(oldest)}.`, link: itemLink(oldest) };
	const link: ReportLink = { kind: "session", childId: lead.childId };
	if (lead.lastStopAt === undefined) return { at: lead.startedAt, text: titleOf(lead), link };
	return { at: lead.lastStopAt, text: `${titleOf(lead)} Last stop at ${clockOf(lead.lastStopAt)}.`, link };
}

const hasEnded = (lead: ReportLead, closed: ClosedItem[]) =>
	closed.some((record) => record.reason === "team lead ended" && record.item.childId === lead.childId && record.closedAt >= lead.startedAt);

function leadSections({ leads, openItems, closedItems }: Records, within: Within) {
	return {
		ran: leads.filter((lead) => within(lead.startedAt) || within(readAt(lead))).map((lead) => ranLine(lead, within)),
		reportedDone: leads
			.filter((lead) => isDone(lead) && within(readAt(lead)))
			.map((lead): ReportLine => ({ at: readAt(lead) as number, text: titleOf(lead), link: { kind: "stop", childId: lead.childId } })),
		stillOpen: leads.filter((lead) => !isDone(lead) && !hasEnded(lead, closedItems)).map((lead) => openLine(lead, openItems)),
	};
}

function itemSections({ openItems, closedItems }: Records, within: Within, nameOf: NameOf) {
	const held = [...openItems, ...closedItems.filter((record) => record.reason !== "allowed").map((record) => record.item)];
	return {
		needsYou: openItems.map((item) => needsYouLine(item, nameOf)),
		yourDecisions: closedItems.filter((record) => record.by === "engineer" && within(record.closedAt)).map(decisionLine),
		heldBack: held
			.filter((item) => item.kind !== "question" && item.kind !== "process-exit" && within(item.time))
			.map((item): ReportLine => ({ at: item.time as number, text: `${targetOf(item, nameOf)}: ${textOf(item)}`, link: itemLink(item) })),
	};
}

function sentLines({ steers, boardSends }: Records, within: Within, nameOf: NameOf): ReportLine[] {
	const sent = steers.filter((steer) => steer.ruleId !== PRESS_RULE_ID && within(steer.sentAt)).map((steer) => steerLine(steer, nameOf));
	const posted = boardSends.filter((send) => send.by === "host" && within(send.at)).map((send) => boardLine(send, nameOf));
	return [...sent, ...posted];
}

/** The lines of each section, each section in time order. */
export function sectionsOf(records: Records, within: Within): Record<SectionName, ReportLine[]> {
	const names = new Map(records.leads.map((lead) => [lead.childId, lead.name]));
	const nameOf: NameOf = (childId) => names.get(childId) ?? childId;
	const sections = { ...leadSections(records, within), ...itemSections(records, within, nameOf), sentWithoutYou: sentLines(records, within, nameOf) };
	for (const lines of Object.values(sections)) lines.sort((a, b) => (a.at ?? Number.MAX_SAFE_INTEGER) - (b.at ?? Number.MAX_SAFE_INTEGER));
	return sections;
}
