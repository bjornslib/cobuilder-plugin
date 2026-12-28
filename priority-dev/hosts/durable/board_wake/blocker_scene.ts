// The steps of the blocker reply tests: raise a blocker, reply to a thread, and read the steers once each due timer fired.
import { setTimeout as pause } from "node:timers/promises";
import { expect } from "vitest";
import { LEADS, type Steer } from "./steer_scene.ts";
import type { TestClock, WakeHost } from "./wake_host.ts";
import { type Host, saved } from "./wake_scene.ts";

export type BlockerHost = WakeHost & { clock: TestClock; steers: Steer[] };

export const line = (childId: string, threadId: string): Steer => ({ childId, text: `Read board thread ${threadId}` });

/** One `raise_blocker` call of a lead, with no `to`, so it names the orchestrator only. It answers the id of its thread. */
export async function raise(h: WakeHost, childId: string = LEADS[0]): Promise<string> {
	await h.call(childId, { action: "raise_blocker", problem: "PROBLEM-the queue drops an item", tried: "a lock", need: "the retry rule" });
	const found = (await h.posts()).find((row) => row.text.includes("PROBLEM-the queue drops an item"));
	expect(found, "the blocker must be on the board").toBeDefined();
	return found!.threadId;
}

/** A reply of a lead, or of the orchestrator by `board_post`. It names nobody, unless `notify` says other. */
export async function reply(h: WakeHost, by: string, threadId: string, text: string, notify?: string[]): Promise<void> {
	const args = { action: "reply", thread_id: threadId, text, ...(notify === undefined ? {} : { agents_to_notify: notify }) };
	if (by === "orchestrator") await h.orchestratorPost(args);
	else await h.call(by, args);
	await saved(h as Host, text);
}

/** Let the 5 second window of the wake pass, and each timer that is due. */
export async function settle(h: BlockerHost): Promise<void> {
	h.clock.advance(5000);
	for (let i = 0; i < 15; i++) {
		await pause(20);
		h.clock.advance(0);
	}
}

/** The steers so far, in any order between two leads. */
export async function expectSteers(h: BlockerHost, expected: Steer[], what = ""): Promise<void> {
	await settle(h);
	for (let i = 0; i < 50 && h.steers.length < expected.length; i++) await pause(20);
	const byLead = (steers: Steer[]) => steers.toSorted((a, b) => a.childId.localeCompare(b.childId));
	expect(byLead(h.steers), `steers ${what}`).toEqual(byLead(expected));
}
