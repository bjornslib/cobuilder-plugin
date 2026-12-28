// The waiting host with one open item of a held board steer: lead B waits on the engineer, and a peer post names it.
import { setTimeout as pause } from "node:timers/promises";
import { expect, onTestFinished } from "vitest";
import { webPageState } from "../engineer_channels/web_page_state.ts";
import { findAttention } from "../attention_notification/attention_item.ts";
import { STEER_RESULT } from "../team_lead_oversight/oversight_tools.ts";
import { textsOf } from "../test_support/transcript_reader.ts";
import { findHeldSteer } from "../waiting_lead/held_steer.ts";
import { LEADS } from "./steer_scene.ts";
import { NEEDS_HUMAN, startWaitingHost, type WaitingSceneOptions } from "./waiting_scene.ts";
import { testClock } from "./wake_host.ts";
import { storeFile } from "./wake_scene.ts";

const [A, B] = LEADS;

/** `store` and `clock` of an earlier host open the same store again, after that host closed. */
export async function openWaiting(options: WaitingSceneOptions = {}, store = storeFile(), clock = testClock()) {
	const host = await startWaitingHost(store, clock, options);
	let closed = false;
	const close = async () => {
		if (!closed) await host.close();
		closed = true;
	};
	onTestFinished(close);
	const items = async () => (await webPageState(host.oversight, store)).attention;
	return { ...host, store, clock, items, close };
}

/** A host with one open item of the waiting lead B. `told` lists the inputs that tell the orchestrator of a press. */
export async function openHeldItem() {
	const h = await openWaiting();
	await h.stop(B, NEEDS_HUMAN);
	await h.call(A, { action: "post", new_channel_name: "findings", text: "peer post", agents_to_notify: [h.addresses[B]!] });
	h.clock.advance(5000);
	for (let i = 0; i < 100 && (await h.items()).length === 0; i++) {
		h.clock.advance(0);
		await pause(20);
	}
	const [item] = await h.items();
	expect(item, "the attention item of lead B").toBeDefined();
	const told = async () => (await textsOf(h.oversight.harness, h.oversight.orchestratorId, "user")).filter((text) => text.includes("attention item #"));
	return { ...h, hash: item!.actionHash, told };
}

export type Waiting = Awaited<ReturnType<typeof openWaiting>>;

/** Let the 5 second window of the wake pass, and each timer that is due. */
export async function settle(h: Waiting): Promise<void> {
	h.clock.advance(5000);
	for (let i = 0; i < 15; i++) {
		await pause(20);
		h.clock.advance(0);
	}
}

/** One new thread of `from` that names each waiting lead of `to`. It answers the hash of the new held item of each, in the order of `to`. */
export async function holdPost(h: Waiting, text: string, to: string[] = [B], from: string = A): Promise<string[]> {
	const before = new Set((await h.items()).map((item) => item.actionHash));
	await h.call(from, { action: "post", new_channel_name: "findings", text, agents_to_notify: to.map((lead) => h.addresses[lead]!) });
	await settle(h);
	const fresh = async () => (await h.items()).filter((item) => !before.has(item.actionHash));
	for (let i = 0; i < 50 && (await fresh()).length < to.length; i++) await pause(20);
	const opened = await fresh();
	expect(opened.map((item) => item.childId).sort(), `the new items of the post "${text}"`).toEqual([...to].sort());
	return to.map((lead) => opened.find((item) => item.childId === lead)!.actionHash);
}

/** After the due timers, exactly the items `open` are open. */
export async function expectOpen(h: Waiting, open: string[], what: string): Promise<void> {
	await settle(h);
	expect((await h.items()).map((item) => item.actionHash).sort(), `open items ${what}`).toEqual([...open].sort());
}

/** Each held item of `open` still has its steer, and each of `closed` has no item and no steer. */
export async function expectHeldSteers(h: Waiting, open: string[], closed: string[] = []): Promise<void> {
	for (const hash of open) expect(await findHeldSteer(h.oversight.harness, hash), `the held steer of the open item ${hash}`).toBeDefined();
	for (const hash of closed) {
		expect(await findHeldSteer(h.oversight.harness, hash), `the held steer of the closed item ${hash}`).toBeUndefined();
		expect(await findAttention(h.oversight.harness, hash), `the closed item ${hash}`).toBeUndefined();
	}
}

/** A steer of the orchestrator to one lead. */
export const answerTo = (childId: string, text = "Use the session store.") => ({ childId, text, followsD1: false });

/** `answerTo` the lead, and it reached the lead. */
export async function steerReaches(h: Waiting, childId: string, text?: string): Promise<void> {
	expect(await h.orchestratorSteer(answerTo(childId, text))).toContain(STEER_RESULT.sent);
}
