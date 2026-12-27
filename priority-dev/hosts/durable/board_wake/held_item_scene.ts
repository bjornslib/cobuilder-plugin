// The waiting host with one open item of a held board steer: lead B waits on the engineer, and a peer post names it.
import { setTimeout as pause } from "node:timers/promises";
import { expect, onTestFinished } from "vitest";
import { webPageState } from "../engineer_channels/web_page_state.ts";
import { textsOf } from "../test_support/transcript_reader.ts";
import { LEADS } from "./steer_scene.ts";
import { NEEDS_HUMAN, startWaitingHost, type WaitingSceneOptions } from "./waiting_scene.ts";
import { testClock } from "./wake_host.ts";
import { storeFile } from "./wake_scene.ts";

const [A, B] = LEADS;

export async function openWaiting(options: WaitingSceneOptions = {}) {
	const store = storeFile();
	const clock = testClock();
	const host = await startWaitingHost(store, clock, options);
	onTestFinished(() => host.close());
	const items = async () => (await webPageState(host.oversight, store)).attention;
	return { ...host, store, clock, items };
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
