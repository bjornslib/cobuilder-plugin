import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished } from "vitest";
import { startWakeHost, testClock, type TestClock, type WakeHost, type WakeHostOptions } from "./wake_host.ts";

export const LEAD_A = "team-lead-7";
export const LEAD_B = "team-lead-8";
export const storeFile = () => join(mkdtempSync(join(tmpdir(), "wake-")), "store.sqlite");
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function openHost(store = storeFile(), clock: TestClock = testClock(), options: WakeHostOptions = {}) {
	const host = await startWakeHost(store, clock, options);
	let closed = false;
	const close = async () => {
		if (!closed) await host.close();
		closed = true;
	};
	onTestFinished(close);
	return { ...host, store, clock, close };
}
export type Host = Awaited<ReturnType<typeof openHost>>;

/** Wait for `count` wake inputs, and fire each timer that is already due, also one that the host sets late. */
export async function expectInputs(h: WakeHost & { clock: TestClock }, count: number, what = ""): Promise<string[]> {
	for (let i = 0; i < 100 && (await h.inputs()).length < count; i++) {
		h.clock.advance(0);
		await pause(20);
	}
	const inputs = await h.inputs();
	expect(inputs.length, `wake inputs ${what}: ${JSON.stringify(inputs)}`).toBe(count);
	return inputs;
}

/** After a moment in which each due timer fired, the transcript holds exactly `count` wake inputs. */
export async function stillInputs(h: WakeHost & { clock: TestClock }, count: number, what = ""): Promise<void> {
	for (let i = 0; i < 15; i++) {
		h.clock.advance(0);
		await pause(20);
	}
	expect((await h.inputs()).length, `wake inputs ${what}`).toBe(count);
}

/** The blocks of one wake input. The input holds nothing but blocks. */
export function blocks(input: string) {
	const block = /<board-data author="([^"<>]*)" thread="([^"<>]*)" message="([^"<>]*)">\n([^\n<>]*)\n<\/board-data>/g;
	expect(input.replace(block, "").trim(), `not only quoted blocks: ${input}`).toBe("");
	return [...input.matchAll(block)].map((m) => ({ author: m[1]!, thread: m[2]!, message: m[3]!, json: m[4]!, text: JSON.parse(m[4]!) as string }));
}

/** A new thread of one lead that names /root, unless `notify` says other. It answers the saved post. */
export async function post(h: Host, childId: string, text: string, notify: string[] = ["/root"]) {
	await h.call(childId, { action: "post", new_channel_name: "findings", text, agents_to_notify: notify });
	return saved(h, text);
}

export async function reply(h: Host, childId: string, threadId: string, text: string) {
	await h.call(childId, { action: "reply", thread_id: threadId, text, agents_to_notify: ["/root"] });
	return saved(h, text);
}

export async function saved(h: Host, text: string) {
	const found = (await h.posts()).find((row) => row.text === text);
	expect(found, `the post "${text}" must be on the board`).toBeDefined();
	return found!;
}
