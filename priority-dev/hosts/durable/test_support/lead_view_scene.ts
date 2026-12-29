import { onTestFinished } from "vitest";
import { serveWebPage } from "../engineer_channels/web_gateway.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { type ConversationEntry, entriesOf, type Redact, TOKEN } from "./conversation_view_scene.ts";
import { waitUntil } from "./transcript_reader.ts";

export type ThreadEntry = ConversationEntry & { author?: string; name?: string; reading?: { state: string; cause?: string } };

const THREAD_KINDS = ["message", "report", "stop"];

/** A gateway in front of `host`. It redacts as the web page host does, unless `redact` says other. */
export async function viewOf(host: OversightHost, storeFile: string, redact: Redact = host.redact): Promise<string> {
	const gateway = await serveWebPage({ host, storeFile, token: TOKEN, port: 0, redact });
	onTestFinished(() => gateway.close());
	return `http://127.0.0.1:${gateway.port}`;
}

export const allEntries = async (base: string, id: string, after?: number) => (await entriesOf(base, id, after)) as ThreadEntry[];

export const threadEntries = (entries: ThreadEntry[]) => entries.filter((entry) => THREAD_KINDS.includes(entry.kind));

/** The thread entries of a lead once `done` holds for them, or what there is after 5 seconds. */
export const threadWhen = (base: string, id: string, done: (entries: ThreadEntry[]) => boolean) =>
	waitUntil(async () => threadEntries(await allEntries(base, id)), done, 5000);

export const threadOf = (base: string, id: string, count: number) => threadWhen(base, id, (entries) => entries.length >= count);
