import { randomUUID } from "node:crypto";
import type { ConversationId } from "@earendil-works/pi-durable";
import { ORCHESTRATOR_ADDRESS } from "../board_wake/wake_outbox.ts";
import type { AuthorRole } from "../lead_threads/lead_threads.ts";
import { redactStrings } from "../secret_sharing/secret_redaction.ts";
import { escapeAttribute } from "../stop_delivery/team_lead_data_quote.ts";
import type { BridgeResult } from "./bridge_result.ts";
import { withAuthorNames } from "./author_names.ts";
import { BLOCKER_ACTION, blockerPost } from "./blocker_threads.ts";
import { type MemberDeps, membersOf } from "./members.ts";
import { runSeatCall, seatOf, storedSeat, type SeatResult, type SeatTurn, unreadAndMark } from "./seat.ts";
import { seatCallQueue, type SeatWait } from "./seat_calls/seat_call_queue.ts";
import { seatCallStore } from "./seat_calls/seat_call_store.ts";
import type { BoardArgs, TeamLeadBoard } from "./team_lead_board_contract.ts";

const DEFAULT_BUDGET_MS = 90_000;
const ALLOWED = new Set(["get_channels", "list_threads", "read_thread", "read_post", "search_posts", "post", "reply", "subscribe", "unsubscribe", "help", "members", BLOCKER_ACTION]);

export type TeamLeadBoardDeps = MemberDeps & { budgetMs?: number | undefined };

/**
 * The arguments that a board call gives. A model can fill each parameter that it does not use with "" or null. Board refuses
 * those, and the model then sends the same call without end.
 */
export const givenArgs = <Args extends object>(args: Args) => Object.fromEntries(Object.entries(args).filter(([, value]) => value !== "" && value !== null)) as Args;

/** A `post` or a `reply` with no words. Board itself takes a text of white space only. */
export const lacksText = (args: BoardArgs) => (args.action === "post" || args.action === "reply") && (typeof args["text"] !== "string" || args["text"].trim() === "");

export const NO_TEXT = "post and reply need a text that is not empty: call it again with your message in text";

/** The refusals of contracts.md that need no seat. */
function refusal(args: BoardArgs): string | undefined {
	const action = args.action ?? "help";
	if (!ALLOWED.has(action)) return `a team lead cannot ${action}`;
	if (args["board_id"] !== undefined) return "a team lead cannot name a board_id";
	if (lacksText(args)) return NO_TEXT;
	if (action === BLOCKER_ACTION && ["problem", "tried", "need"].some((field) => typeof args[field] !== "string")) return `${BLOCKER_ACTION} needs problem, tried, and need`;
	return undefined;
}

/** `value` as one line of JSON with no `<` or `>`, so no text in it can close a data block. */
export const quoteJson = (value: unknown) => JSON.stringify(value).replaceAll("<", "\\u003c").replaceAll(">", "\\u003e");

// The orchestrator posts under its own address only, and a team lead under the address of its seat.
const roleOfAuthor = (address: string): AuthorRole => (address === ORCHESTRATOR_ADDRESS ? "own orchestrator" : "team lead");

/** One quoted data block. */
function dataBlock(childId: string, args: BoardArgs, text: string, unread: number | undefined): string {
	const thread = typeof args["thread_id"] === "string" ? args["thread_id"] : "";
	const marks = unread === undefined ? "" : ` unread="${unread}"`;
	return `<board-data lead="${escapeAttribute(childId)}" thread="${escapeAttribute(thread)}"${marks}>\n${quoteJson(text)}\n</board-data>`;
}

/** A team lead may name only its own seat as `target_agent`. Board assigns the address, and `help` of the seat names it. */
async function namesAnother(d: TeamLeadBoardDeps, childId: string, target: unknown, waits: SeatWait): Promise<boolean> {
	const help = await runSeatCall(d.harness, await seatOf(d, childId), `seat-address:${randomUUID()}`, { action: "help" }, { waits });
	if (!help.ok) throw new Error(help.reason);
	return (help.details as { agent_name?: unknown }).agent_name !== target;
}

/** Board refuses a `new_channel_name` that exists. A second team lead can name the same one, so its post goes into that channel. */
async function write(d: TeamLeadBoardDeps, seat: ConversationId, requestId: string, args: BoardArgs, turn: SeatTurn): Promise<SeatResult> {
	const result = await runSeatCall(d.harness, seat, requestId, args, turn);
	const { new_channel_name, ...rest } = args;
	if (result.ok || args.action !== "post" || new_channel_name === undefined || !result.reason.includes("Channel already exists")) return result;
	return runSeatCall(d.harness, seat, `${requestId}:existing`, { ...rest, channel_name: new_channel_name }, turn);
}

/** Makes one accepted call in the seat of the lead. `waits` leaves the wait for that seat out of the time of the call. */
async function answer(d: TeamLeadBoardDeps, childId: string, dialogId: string, args: BoardArgs, open: (childId: string) => Promise<unknown>, waits: SeatWait): Promise<BridgeResult> {
	if (args["target_agent"] !== undefined && (await namesAnother(d, childId, args["target_agent"], waits))) return { v: 1, ok: false, reason: "target_agent can name only your own seat" };
	let members = args.action === BLOCKER_ACTION ? await membersOf(d, childId, open) : undefined;
	const call = args.action === BLOCKER_ACTION ? blockerPost(args, members!) : args;
	if (typeof call === "string") return { v: 1, ok: false, reason: call };
	const turn = { waits, blocker: args.action === BLOCKER_ACTION };
	const result = await write(d, await seatOf(d, childId), `board-call:${dialogId}`, redactStrings(d.redact, call), turn);
	if (!result.ok) return { v: 1, ok: false, reason: result.reason };
	const reads = args.action === "read_thread" || args.action === "list_threads";
	const unread = reads ? await unreadAndMark(d, childId, args, result.text) : undefined;
	members ??= await membersOf(d, childId, open);
	const names = new Map(members.map((member) => [member.address, member.name]));
	return { v: 1, ok: true, text: dataBlock(childId, args, withAuthorNames(result.text, (address) => names.get(address), roleOfAuthor), unread) };
}

/** The board of the team leads, and `open`, which makes the seat of a started team lead. The work of one team lead runs one at a time. */
export function teamLeadBoard(d: TeamLeadBoardDeps): TeamLeadBoard & { open(childId: string): Promise<ConversationId> } {
	const store = seatCallStore(d.harness);
	const queue = seatCallQueue(store, d.budgetMs ?? DEFAULT_BUDGET_MS);
	// Only the making of a seat waits for the queue, so a stored one is there while a call of its lead runs.
	const open = async (childId: string) => (await storedSeat(d, childId)) ?? queue.serial(childId, () => seatOf(d, childId));
	/** A refused call is not stored. The host answers `members` itself. */
	const resultOf = async (childId: string, dialogId: string, args: BoardArgs): Promise<BridgeResult> => {
		const reason = refusal(args);
		if (reason !== undefined) return { v: 1, ok: false, reason };
		const openFrom = (other: string) => (other === childId ? seatOf(d, other).then(() => {}) : open(other));
		if (args.action === "members") return { v: 1, ok: true, text: dataBlock(childId, args, JSON.stringify({ members: await membersOf(d, childId, open) }), undefined) };
		return queue.call(childId, dialogId, args, (waits) => answer(d, childId, dialogId, args, openFrom, waits));
	};
	const callBoard = async (childId: string, dialogId: string, args: BoardArgs) => {
		const result = await resultOf(childId, dialogId, givenArgs(args));
		const notices = await store.pendingNotices(childId);
		return notices.length === 0 ? result : { ...result, pending_outcomes: notices };
	};
	return {
		callBoard,
		call: (childId, args) => callBoard(childId, randomUUID(), args),
		markLeadReported: (childId, requestIds) => store.markReported(childId, requestIds),
		open,
	};
}
