import { createReportDelivery, type ReportDelivery, type ReportDeliveryOptions } from "../day_report/report_delivery.ts";
import { type ReportHost, reportSources } from "../day_report/report_sources.ts";
import { userChatsOf } from "../telegram_delivery/telegram_delivery_record.ts";
import { type TelegramSetting, usernameKey } from "../telegram_delivery/telegram_job_chat.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import type { TelegramApi } from "./telegram_channel.ts";

export type TelegramReportOptions = {
	host: ReportHost & Pick<OversightHost, "redact" | "steering">;
	api: TelegramApi;
	allow: Set<number>;
	setting: TelegramSetting;
	/** The host-local time of day of the send. */
	at: ReportDeliveryOptions["at"];
	storeFile: string;
};

/**
 * Send the day report of the host to Telegram once a day: to the chat of the all-jobs user, or else to each allowed sender. The all-jobs user
 * gets none until the host knows his chat.
 */
export function startTelegramReport({ host, api, allow, setting, at, storeFile }: TelegramReportOptions): Promise<ReportDelivery> {
	const chats = async () => {
		if (!setting.allJobs) return [...allow];
		const chat = (await userChatsOf(host.harness))[usernameKey(setting.username)];
		return chat === undefined ? [] : [chat];
	};
	return createReportDelivery({
		harness: host.harness,
		sources: reportSources({ host, storeFile }),
		redact: (text) => host.redact(text),
		at,
		chats,
		send: (message) => api.sendMessage(message),
		now: () => host.steering.now(),
	});
}
