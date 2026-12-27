import { openBoardFamilyHost } from "../board_family_host.ts";
import type { BoardArgs, BridgeResult } from "../board_family_contract.ts";

const LEAD_IDS = ["alpha", "beta"] as const;
const ROUNDS = 4;

/** The facts of the run that the spike record states. */
export type SeatPostRunOutput = {
	threadIds: string[];
	unreadCount: number;
	seatAddresses: Record<string, string>;
	callTimesMs: { min: number; median: number; max: number };
	callCount: number;
	/** The author on the saved post of each member. */
	authors: { alpha: string; beta: string; orchestrator: string };
	/** One seat call on an idle seat: its model requests, and whether the system prompt held the Board section. */
	idleSeatCall: { modelRequests: number; boardSectionInSystemPrompt: boolean };
};

export type RunSeatPost = (o: { storeFile: string; leadIds?: string[] }) => Promise<SeatPostRunOutput>;

/** Undo the quoting escapes of a bridge result, so the run can read a JSON field or a block attribute. */
function unquote(text: string): string {
	return text.replaceAll("\\u003c", "<").replaceAll("\\u003e", ">").replaceAll('\\"', '"');
}

function quotedField(text: string, field: string): string {
	const match = unquote(text).match(new RegExp(`"${field}"\\s*:\\s*"([^"]+)"`));
	if (match === null) throw new Error(`no "${field}" in the bridge result: ${unquote(text).slice(0, 120)}`);
	return match[1]!;
}

function unreadCountOf(text: string): number {
	const match = unquote(text).match(/unread="(\d+)"/);
	if (match === null) throw new Error(`no unread count in the bridge result: ${unquote(text).slice(0, 120)}`);
	return Number(match[1]);
}

function stats(times: number[]): { min: number; median: number; max: number } {
	const sorted = [...times].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	const median = sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
	return { min: sorted[0]!, median, max: sorted[sorted.length - 1]! };
}

type ProbeHost = Awaited<ReturnType<typeof openBoardFamilyHost>>;
type Call = (lead: string, dialog: string, args: BoardArgs) => Promise<string>;

function textOf(result: BridgeResult, dialog: string): string {
	if (!result.ok) throw new Error(`call ${dialog} failed: ${result.reason}`);
	return result.text;
}

/** One `help` call per seat names its address. The first one also gives the facts of a seat call on an idle seat. */
async function addressSeats(host: ProbeHost, leadIds: string[]) {
	const seatAddresses: Record<string, string> = {};
	let idleSeatCall: SeatPostRunOutput["idleSeatCall"] | undefined;
	for (const lead of leadIds) {
		const before = host.systemPrompts.length;
		const dialog = `${lead}-address`;
		seatAddresses[lead] = quotedField(textOf(await host.callBoard(lead, dialog, { action: "help" }), dialog), "agent_name");
		const prompts = host.systemPrompts.slice(before);
		idleSeatCall ??= {
			modelRequests: prompts.length,
			// "Board: " opens the documentation section that the Board extension adds.
			boardSectionInSystemPrompt: prompts.length > 0 && prompts.every((prompt) => prompt.includes("Board: ")),
		};
	}
	if (idleSeatCall === undefined) throw new Error("the run needs a seat");
	return { seatAddresses, idleSeatCall };
}

/** alpha posts, beta replies, alpha reads, beta replies, alpha reads. Returns the thread and the last unread count. */
async function callSequence(host: ProbeHost, call: Call): Promise<{ threadId: string; unreadCount: number }> {
	let threadId = "";
	let unreadCount = 0;
	for (let round = 0; round < ROUNDS; round++) {
		const text = `round ${round}: parser rejects the new format`;
		if (round === 0) {
			await call("alpha", "r0-post", { action: "post", new_channel_name: "blockers", text });
			threadId = (await host.boardPosts())[0]!.threadId;
		} else {
			await call("alpha", `r${round}-alpha-post`, { action: "reply", thread_id: threadId, text });
		}
		const read: BoardArgs = { action: "read_thread", thread_id: threadId };
		await call("beta", `r${round}-beta-reply`, { action: "reply", thread_id: threadId, text: `round ${round}: confirmed on my repo too` });
		await call("alpha", `r${round}-alpha-read-1`, read);
		await call("beta", `r${round}-beta-reply-2`, { action: "reply", thread_id: threadId, text: `round ${round}: beta confirms again` });
		unreadCount = unreadCountOf(await call("alpha", `r${round}-alpha-read-2`, read));
	}
	return { threadId, unreadCount };
}

/** The orchestrator replies, then the author of one saved post of each member is read. */
async function memberAuthors(host: ProbeHost, threadId: string): Promise<SeatPostRunOutput["authors"]> {
	const text = "orchestrator: seen";
	textOf(await host.callAsOrchestrator("orch-reply", { action: "reply", thread_id: threadId, text }), "orch-reply");
	const rows = await host.boardPosts();
	const authorOf = (part: string) => {
		const row = rows.find((post) => post.text.includes(part));
		if (row === undefined) throw new Error(`no saved post with "${part}"`);
		return row.author;
	};
	return { alpha: authorOf("parser rejects"), beta: authorOf("confirmed on my repo"), orchestrator: authorOf(text) };
}

/** The pinned call sequence of slice 1, for four rounds, which is 20 timed seat calls. */
export const runSeatPost: RunSeatPost = async (o) => {
	const leadIds = o.leadIds ?? [...LEAD_IDS];
	const host = await openBoardFamilyHost({ storeFile: o.storeFile, leadIds });
	const times: number[] = [];
	try {
		const { seatAddresses, idleSeatCall } = await addressSeats(host, leadIds);
		const call: Call = async (lead, dialog, args) => {
			const start = performance.now();
			const result = await host.callBoard(lead, dialog, args);
			times.push(performance.now() - start);
			return textOf(result, dialog);
		};
		const { threadId, unreadCount } = await callSequence(host, call);
		const authors = await memberAuthors(host, threadId);
		const threadIds = [...new Set((await host.boardPosts()).map((row) => row.threadId))];
		return { threadIds, unreadCount, seatAddresses, callTimesMs: stats(times), callCount: times.length, authors, idleSeatCall };
	} finally {
		await host.close();
	}
};

async function main(): Promise<void> {
	const storeFile = process.argv[2] ?? `/tmp/board-seat-run-${Date.now()}.sqlite`;
	const output = await runSeatPost({ storeFile });
	process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
}

if (process.argv[1] !== undefined && import.meta.url === new URL(process.argv[1], "file://").href) {
	await main();
}
