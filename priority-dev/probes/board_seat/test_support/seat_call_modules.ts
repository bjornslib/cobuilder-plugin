import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "vitest";
import type { BoardFamilyHost, PendingNotice } from "../board_family_contract.ts";
import { exportOf } from "./board_seat_modules.ts";

/** What slice 3 adds to the host contract. */
export type KillPoint = "queued" | "before-commit" | "after-commit";
export type SeatCallState = "queued" | "in-flight" | "unknown" | "done";
export type KillHook = (point: KillPoint, requestId: string) => void | Promise<void>;
export type PendingOutcome = PendingNotice & { lead_reported: boolean; orchestrator_notified: boolean };
export type SeatCallHost = BoardFamilyHost & {
	seatCalls(): Promise<{ requestId: string; leadId: string; state: SeatCallState }[]>;
	pendingOutcomes(leadId: string): Promise<PendingOutcome[]>;
};
export type OpenSeatCallHost = (o: { storeFile: string; leadIds: string[]; budgetMs?: number; at?: KillHook }) => Promise<SeatCallHost>;

export const NOT_RUN = "not run: the host restarted";
export const UNKNOWN = "outcome unknown: the host restarted during the call";

const opened = new Set<SeatCallHost>();
const dirs: string[] = [];

export async function tempStore(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), "board-kill-test-"));
	dirs.push(dir);
	return join(dir, "store.sqlite");
}

export async function openSeatHost(storeFile: string, o: { budgetMs?: number; at?: KillHook } = {}): Promise<SeatCallHost> {
	const open = await exportOf<OpenSeatCallHost>("../board_family_host.ts", "openBoardFamilyHost");
	const host = await open({ storeFile, leadIds: ["alpha"], ...o });
	opened.add(host);
	return host;
}

export async function closeHost(host: SeatCallHost): Promise<void> {
	if (opened.delete(host)) await host.close();
}

export async function closeSeatHosts(): Promise<void> {
	for (const host of [...opened]) await closeHost(host);
	for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
}

export async function stateOf(host: SeatCallHost, requestId: string): Promise<SeatCallState | undefined> {
	expect(typeof host.seatCalls, "the host must have seatCalls").toBe("function");
	return (await host.seatCalls()).find((call) => call.requestId === requestId)?.state;
}

export async function outcomesOf(host: SeatCallHost, leadId = "alpha"): Promise<PendingOutcome[]> {
	expect(typeof host.pendingOutcomes, "the host must have pendingOutcomes").toBe("function");
	return host.pendingOutcomes(leadId);
}

export async function postsOf(host: BoardFamilyHost, text: string): Promise<number> {
	return (await host.boardPosts()).filter((post) => post.text === text).length;
}
