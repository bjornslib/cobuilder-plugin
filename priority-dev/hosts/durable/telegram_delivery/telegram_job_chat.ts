import { type Harness, ToolResultEntry } from "@earendil-works/pi-durable";
import { unescapeData } from "../engineer_channels/web_page_state.ts";
import { type EngineerMessage, readEntries } from "./engineer_message.ts";

/** `--telegram-all-jobs <username>`: with it, every message to the engineer goes to the chat of that user. The username has no leading @, and any letter case matches. */
export type TelegramSetting = { allJobs: false } | { allJobs: true; username: string };

/** The Telegram chats that the store keeps: the chat of each job (a team lead) by its id, and the chat of each user that wrote to the bot by lower-case username. */
export type JobChats = { jobs: Record<string, number>; users: Record<string, number>; origins?: Record<string, number> };

/** The key of a Telegram username in `JobChats.users`: no leading @, lower case. */
export const usernameKey = (username: string) => username.replace(/^@/, "").toLowerCase();

/**
 * The Telegram chat of one message to the engineer, or null for the web page only. A grant item goes to the chat of the Telegram message that
 * started its turn. With the setting, the chat of its username takes every message once the
 * host knows it. Otherwise a message about a job that started on Telegram goes to the chat of that job.
 */
export function telegramChatFor(m: EngineerMessage, jobs: JobChats, setting: TelegramSetting): number | null {
	const origin = m.from === undefined ? undefined : jobs.origins?.[m.from];
	if (origin !== undefined) return origin;
	const user = setting.allJobs ? jobs.users[usernameKey(setting.username)] : undefined;
	if (user !== undefined) return user;
	return m.about === undefined ? null : (jobs.jobs[m.about] ?? null);
}

const STARTED = /^<team-lead-data childId="([^"]+)">\nstarted: /;

/** The id of each team lead that `start_team_lead` started in the entries from `from` to `to`, the entries of one answered input. */
export async function jobsStartedIn(harness: Harness, orchestratorId: string, from: number, to: number): Promise<string[]> {
	const entries = await readEntries(harness, orchestratorId, from, to);
	return entries.flatMap((entry) => {
		if (!ToolResultEntry.is(entry)) return [];
		return (entry.model ?? []).flatMap((message) => {
			if (message.role !== "toolResult" || message.toolName !== "start_team_lead") return [];
			const started = STARTED.exec(message.content.map((block) => (block.type === "text" ? block.text : "")).join(""));
			return started === null ? [] : [unescapeData(started[1] as string)];
		});
	});
}
