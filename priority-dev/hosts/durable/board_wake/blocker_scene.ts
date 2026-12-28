// The steps of the blocker reply tests: raise a blocker, write into a thread, and read the steers once each due timer fired.
import { setTimeout as pause } from "node:timers/promises";
import { expect, onTestFinished } from "vitest";
import type { BoardArgs } from "../team_lead_board/team_lead_board_contract.ts";
import type { Waiting } from "./held_item_scene.ts";
import { LEADS, startSteerHost, type Steer } from "./steer_scene.ts";
import { type TestClock, testClock, type WakeHost } from "./wake_host.ts";
import { type Host, saved, storeFile } from "./wake_scene.ts";

export type BlockerHost = WakeHost & { clock: TestClock; steers: Steer[] };

export const line = (childId: string, threadId: string): Steer => ({ childId, text: `Read board thread ${threadId}` });

/** One `raise_blocker` call of a lead, with no `to`, so it names the orchestrator only. It answers the id of its thread. */
export async function raise(h: WakeHost, childId: string = LEADS[0]): Promise<string> {
	await h.call(childId, { action: "raise_blocker", problem: "PROBLEM-the queue drops an item", tried: "a lock", need: "the retry rule" });
	const found = (await h.posts()).find((row) => row.text.includes("PROBLEM-the queue drops an item"));
	expect(found, "the blocker must be on the board").toBeDefined();
	return found!.threadId;
}

/** One board write of a lead, or of the orchestrator by `board_post`. It answers the saved post, once the board holds its text. */
export async function write(h: WakeHost, by: string, args: BoardArgs & { text: string }) {
	if (by === "orchestrator") await h.orchestratorPost(args);
	else await h.call(by, args);
	return saved(h as Host, args.text);
}

/** A write into a thread, in one of the two forms that the board takes. It names nobody, unless `notify` says other. */
const intoThread =
	(action: "reply" | "post") =>
	(h: WakeHost, by: string, threadId: string, text: string, notify?: string[]) =>
		write(h, by, { action, thread_id: threadId, text, ...(notify === undefined ? {} : { agents_to_notify: notify }) });

export const reply = intoThread("reply");
export const postIn = intoThread("post");

/** A host with three leads that can be steered. It closes when the test ends. */
export async function openBlockerHost() {
	const clock = testClock();
	const host = await startSteerHost(storeFile(), clock);
	onTestFinished(() => host.close());
	return { ...host, clock };
}

/** The raiser waits on the engineer: one attention item holds the steer of its thread, and no steer is sent. */
export async function expectHeldRaiser(h: Waiting, threadId: string): Promise<void> {
	await settle(h);
	for (let i = 0; i < 50 && (await h.items()).length === 0; i++) await pause(20);
	await settle(h);
	expect(h.steers).toEqual([]);
	expect((await h.items()).map(({ childId, verdict, ruleId, text }) => ({ childId, verdict, ruleId, text }))).toEqual([
		{ childId: LEADS[0], verdict: "ASK", ruleId: "lead-waits-for-engineer", text: line(LEADS[0], threadId).text },
	]);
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
