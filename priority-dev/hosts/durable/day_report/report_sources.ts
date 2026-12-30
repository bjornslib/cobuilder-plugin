import { type AttentionItem, openAttentionItems } from "../attention_notification/attention_item.ts";
import { type ClosedItem, listClosedItems } from "../attention_notification/closed_item.ts";
import { type BoardSend, boardSendsOf } from "../board_wake/board_sends.ts";
import { AUTHORIZATION_RECORD_KIND, type AuthorizationRecord } from "../steer_delivery/authorization_record.ts";
import type { OversightHost, StartedTeamLead } from "../team_lead_oversight/oversight_host.ts";
import { liveValues } from "../waiting_work_report/waiting_work_report.ts";

/** A team lead as the report names it. */
export type ReportLead = Pick<StartedTeamLead, "childId" | "task" | "startedAt" | "lastStopAt" | "newest"> & { name: string };

/** The host records that the day report reads. Each read stands on its own, and none reads a session file or calls the machine of a team lead. */
export type ReportSources = {
	leads(): Promise<ReportLead[]>;
	openItems(): Promise<AttentionItem[]>;
	closedItems(): Promise<ClosedItem[]>;
	steers(): Promise<AuthorizationRecord[]>;
	boardSends(): Promise<BoardSend[]>;
};

export type ReportHost = Pick<OversightHost, "harness" | "storage" | "teamLeads" | "leadName">;

export function reportSources({ host, storeFile }: { host: ReportHost; storeFile: string }): ReportSources {
	return {
		leads: async () =>
			host.teamLeads().map(({ childId, task, startedAt, lastStopAt, newest }) => ({
				childId,
				name: host.leadName(childId) ?? childId,
				task,
				startedAt,
				lastStopAt,
				newest,
			})),
		openItems: () => openAttentionItems(host.harness, host.storage),
		closedItems: async () => listClosedItems(storeFile),
		steers: async () => liveValues(storeFile, [AUTHORIZATION_RECORD_KIND]).get(AUTHORIZATION_RECORD_KIND) as AuthorizationRecord[],
		boardSends: () => boardSendsOf(host.harness),
	};
}
