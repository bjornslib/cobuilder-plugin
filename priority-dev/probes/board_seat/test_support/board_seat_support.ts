import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "vitest";
import type { BoardArgs, BoardFamilyHost, BridgeResult } from "../board_family_contract.ts";
import { loadOpenBoardFamilyHost } from "./board_seat_modules.ts";

/** The two seats of the slice, as team lead ids. */
export const LEAD_IDS = ["alpha", "beta"];

/** The steer pattern of ADR-0055. E1 checks the Board 0.13 thread ids against it. */
export const THREAD_ID = /^[A-Za-z0-9_-]{1,64}$/;

export const ALPHA_TEXT = "Parser rejects the new format";
export const BETA_TEXT = "Confirmed on my repo too";

const opened: { host: BoardFamilyHost; dir: string }[] = [];

/** Open the host on a fresh temp store, with the seats of the slice. `closeAll` closes it after each test. */
export async function openTestHost(leadIds: string[] = LEAD_IDS): Promise<BoardFamilyHost> {
	const open = await loadOpenBoardFamilyHost();
	const dir = await mkdtemp(join(tmpdir(), "board-seat-test-"));
	const host = await open({ storeFile: join(dir, "store.sqlite"), leadIds });
	opened.push({ host, dir });
	return host;
}

export async function closeAll(): Promise<void> {
	for (const { host, dir } of opened.splice(0)) {
		await host.close();
		await rm(dir, { recursive: true, force: true });
	}
}

/** One `board` call of the orchestrator. The check keeps a missing method a failing assertion, not a type crash. */
export async function asOrchestrator(host: BoardFamilyHost, dialogId: string, args: BoardArgs): Promise<BridgeResult> {
	expect(typeof host.callAsOrchestrator, "the host must have callAsOrchestrator").toBe("function");
	return host.callAsOrchestrator(dialogId, args);
}

/** The reason of a refusal, or "" when the call was allowed. */
export function refusalReason(result: BridgeResult): string {
	return result.ok ? "" : result.reason;
}

/** Undo the quoting escapes of a bridge result, so a test can read a JSON field or a block attribute. */
function unquote(text: string): string {
	return text.replaceAll("\\u003c", "<").replaceAll("\\u003e", ">").replaceAll('\\"', '"');
}

/** One quoted field of a result, such as the `agent_name` or the `board_id` that `help` names. */
export function quotedField(result: BridgeResult, field: string): string {
	const flat = unquote(result.ok ? result.text : result.reason);
	const match = flat.match(new RegExp(`"${field}"\\s*:\\s*"([^"]+)"`));
	if (match === null) throw new Error(`no "${field}" in the quoted result: ${flat.slice(0, 120)}`);
	return match[1]!;
}

/** The unread count a bridge result names, as a JSON field or as a block attribute. */
export function unreadCountOf(result: BridgeResult): number {
	const flat = unquote(result.ok ? result.text : result.reason);
	const match = flat.match(/"unread"\s*:\s*(\d+)/) ?? flat.match(/unread="(\d+)"/);
	if (match === null) throw new Error(`no unread count in the quoted result: ${flat.slice(0, 120)}`);
	return Number(match[1]);
}

/** alpha posts one new thread on a fresh host. The thread id comes from the host read, not from a parse. */
export async function seededThread(): Promise<{ host: BoardFamilyHost; threadId: string }> {
	const host = await openTestHost();
	const post = await host.callBoard("alpha", "seed-post", { action: "post", new_channel_name: "blockers", text: ALPHA_TEXT });
	expect(post.ok, "the seat post must succeed").toBe(true);
	const rows = await host.boardPosts();
	expect(rows).toHaveLength(1);
	expect(rows[0]!.text).toBe(ALPHA_TEXT);
	return { host, threadId: rows[0]!.threadId };
}