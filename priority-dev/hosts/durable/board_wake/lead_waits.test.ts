import { spawn } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { pressItem } from "../engineer_channels/engineer_press.ts";
import { webPageState } from "../engineer_channels/web_page_state.ts";
import { LEADS, type Steer } from "./steer_scene.ts";
import { NEEDS_HUMAN, NOT_WAITING, type Printed, type Read, startWaitingHost, type WaitingSceneOptions } from "./waiting_scene.ts";
import { START, testClock, type TestClock } from "./wake_host.ts";
import { saved, storeFile } from "./wake_scene.ts";

// Slice 18 of priority-dev-board: a team lead that waits on the engineer gets no board steer without his Allow.

const TIMEOUT = 90_000;
const [A, B] = LEADS;
const RULE = "lead-waits-for-engineer";
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function open(store = storeFile(), clock: TestClock = testClock(), options: WaitingSceneOptions = {}) {
	const host = await startWaitingHost(store, clock, options);
	let closed = false;
	const close = async () => {
		if (!closed) await host.close();
		closed = true;
	};
	onTestFinished(close);
	return { ...host, store, clock, close };
}
type Host = Awaited<ReturnType<typeof open>>;

/** Let the 5 second window of the wake pass, and each timer that is due. */
async function settle(h: Host): Promise<void> {
	h.clock.advance(5000);
	for (let i = 0; i < 15; i++) {
		await pause(20);
		h.clock.advance(0);
	}
}

/** The open attention items that the web page shows, oldest first. */
const items = async (h: Host) => (await webPageState(h.oversight, h.store)).attention.toSorted((a, b) => a.number - b.number);

async function expectSteers(h: Host, expected: Steer[], what = ""): Promise<void> {
	await settle(h);
	for (let i = 0; i < 50 && h.steers.length < expected.length; i++) await pause(20);
	expect(h.steers, `steers ${what}`).toEqual(expected);
}

const line = (threadId: string): Steer => ({ childId: B, text: `Read board thread ${threadId}` });

/** Lead B got no steer beyond `sent`, and the page shows one item for each thread id of `threads`, in order. */
async function expectHeld(h: Host, threads: string[], sent: Steer[] = [], what = "") {
	await settle(h);
	for (let i = 0; i < 50 && (await items(h)).length < threads.length; i++) await pause(20);
	expect(h.steers, `steers ${what}`).toEqual(sent);
	const shown = await items(h);
	expect(shown.map(({ childId, verdict, ruleId, text }) => ({ childId, verdict, ruleId, text })), `attention items ${what}`).toEqual(
		threads.map((threadId) => ({ childId: B, verdict: "ASK", ruleId: RULE, text: line(threadId).text })),
	);
	return shown;
}

/** A new thread of lead A that names lead B. It answers the thread id. */
async function post(h: Host, text: string): Promise<string> {
	await h.call(A, { action: "post", new_channel_name: "findings", text, agents_to_notify: [h.addresses[B]!] });
	return (await saved(h, text)).threadId;
}

async function reply(h: Host, threadId: string, text: string): Promise<void> {
	await h.call(A, { action: "reply", thread_id: threadId, text, agents_to_notify: [h.addresses[B]!] });
}

const WAITING: [string, Read][] = [
	["needs_human true", NEEDS_HUMAN],
	["an abstention on a question stop", { needs_human: null, stop_kind: "question", abstain: { reason: "model_error" } }],
	["a question stop with needs_human false", { needs_human: false, stop_kind: "question", abstain: null }],
];

/** What `priority read` prints, with exit 0, when it gives no judgement: for example when its model call fails. */
const abstention = (reason: string): Printed => {
	const why = { reason, detail: "404 page not found" };
	return { needs_human: null, stop_kind: "turn_end", status: null, priority: null, abstain: why, digest_abstain: why };
};

describe("a post that names a lead whose reading abstains", () => {
	it.each(["model_error", "brief_too_large", "no_actionable_stop"])("sends the steer with no press after %s", { timeout: TIMEOUT }, async (reason) => {
		const h = await open();
		await h.stop(B, abstention(reason));
		const thread = await post(h, "after the abstention");
		await expectSteers(h, [line(thread)]);
		expect(await items(h)).toEqual([]);
	});

	it.each(["model_error", "brief_too_large"])("shows the stop on the page as not read, with the cause %s", { timeout: TIMEOUT }, async (reason) => {
		const h = await open();
		await h.stop(B, abstention(reason));
		const lead = (await webPageState(h.oversight, h.store)).teamLeads.find((found) => found.id === B);
		expect(lead?.reading).toEqual({ state: "not read", cause: expect.stringContaining(reason) });
	});
});

describe("a post that names a lead that waits on the engineer", () => {
	it.each(WAITING)("sends no steer and opens an attention item after %s", { timeout: TIMEOUT }, async (_name, read) => {
		const h = await open();
		await h.stop(B, read);
		const thread = await post(h, "peer post");
		const [item] = await expectHeld(h, [thread]);
		expect(item!.number).toBe(1);
		expect(item!.reason).not.toBe("");
		h.clock.advance(3_600_000);
		await expectHeld(h, [thread], [], "an hour later");
	});

	it.each(["fail", "no-json"] as const)("sends the steer with no press after a read that ends as %s", { timeout: TIMEOUT }, async (read) => {
		const h = await open();
		await h.stop(B, read);
		const thread = await post(h, "after the failed read");
		await expectSteers(h, [line(thread)]);
		expect(await items(h)).toEqual([]);
	});

	it.each([
		["waits", NEEDS_HUMAN],
		["does not wait", NOT_WAITING],
	] as const)("sends the steer at once while the read is in progress, and opens no item when the Reading says the lead %s", { timeout: TIMEOUT }, async (_name, printed) => {
		const h = await open();
		const stopped = h.stop(B, "hang");
		const thread = await post(h, "during the read");
		await expectSteers(h, [line(thread)], "during the read");
		expect(await items(h)).toEqual([]);
		await h.release(B, printed);
		await stopped;
		await expectSteers(h, [line(thread)], "after the read");
		expect(await items(h)).toEqual([]);
	});
});

describe("a new stop of a lead whose earlier Reading says it waits", () => {
	it("holds no board steer while its reading runs: the steer goes with no press, and the earlier item stays open", { timeout: TIMEOUT }, async () => {
		const h = await open();
		await h.stop(B, NEEDS_HUMAN);
		const first = await post(h, "while it waits");
		const [held] = await expectHeld(h, [first]);
		const stopped = h.stop(B, "hang");
		const second = await post(h, "during the read of the new stop");
		await expectSteers(h, [line(second)], "during the read");
		expect((await items(h)).map((item) => item.actionHash)).toEqual([held?.actionHash]);
		await h.release(B, NEEDS_HUMAN);
		await stopped;
	});
});

describe("the press on the item of a waiting lead", () => {
	it("Allow sends the fixed line once, and closes the item", { timeout: TIMEOUT }, async () => {
		const h = await open();
		await h.stop(B, NEEDS_HUMAN);
		const thread = await post(h, "allow me");
		const [item] = await expectHeld(h, [thread]);
		expect(await pressItem(h.oversight, item!.actionHash, "allow")).toBe("sent");
		await expectSteers(h, [line(thread)], "after Allow");
		expect(await pressItem(h.oversight, item!.actionHash, "allow")).toBe("unknown");
		await expectSteers(h, [line(thread)], "after a second press");
		expect(await items(h)).toEqual([]);
	});

	it("Allow sends the line also after an earlier steer for the same thread", { timeout: TIMEOUT }, async () => {
		const h = await open();
		const thread = await post(h, "before any stop");
		await expectSteers(h, [line(thread)]);
		await h.stop(B, NEEDS_HUMAN);
		await reply(h, thread, "second post");
		await reply(h, thread, "third post");
		const [second, third] = await expectHeld(h, [thread, thread], [line(thread)]);
		expect(await pressItem(h.oversight, second!.actionHash, "allow")).toBe("sent");
		await expectSteers(h, [line(thread), line(thread)], "after the first Allow");
		expect(await pressItem(h.oversight, third!.actionHash, "allow")).toBe("sent");
		await expectSteers(h, [line(thread), line(thread), line(thread)], "after the second Allow");
	});

	it("Allow is exempt from the cap of 10 steers in an hour", { timeout: 180_000 }, async () => {
		const h = await open();
		const thread = await post(h, "post 1.");
		const sent = [line(thread)];
		await expectSteers(h, sent);
		for (let i = 2; i <= 10; i++) {
			await reply(h, thread, `post ${i}.`);
			sent.push(line(thread));
			await expectSteers(h, sent, `after post ${i}`);
		}
		await h.stop(B, NEEDS_HUMAN);
		await reply(h, thread, "post 11.");
		const [item] = await expectHeld(h, [thread], sent);
		expect(await pressItem(h.oversight, item!.actionHash, "allow")).toBe("sent");
		await expectSteers(h, [...sent, line(thread)], "after Allow over the cap");
	});

	it("Deny sends nothing, and the lead still waits", { timeout: TIMEOUT }, async () => {
		const h = await open();
		await h.stop(B, NEEDS_HUMAN);
		const thread = await post(h, "deny me");
		const [item] = await expectHeld(h, [thread]);
		expect(await pressItem(h.oversight, item!.actionHash, "deny")).toBe("denied");
		await expectHeld(h, [], [], "after Deny");
		const next = await post(h, "after the deny");
		await expectHeld(h, [next], [], "of the next post");
	});
});

describe("the end of the hold", () => {
	it("comes with an Allow press: the next post wakes the lead with no press, until it waits again", { timeout: TIMEOUT }, async () => {
		const h = await open();
		await h.stop(B, NEEDS_HUMAN);
		const thread = await post(h, "first");
		const [item] = await expectHeld(h, [thread]);
		await pressItem(h.oversight, item!.actionHash, "allow");
		const next = await post(h, "after the press");
		await expectSteers(h, [line(thread), line(next)], "with no press");
		expect(await items(h)).toEqual([]);
		await h.stop(B, NEEDS_HUMAN);
		const again = await post(h, "after the new stop");
		await expectHeld(h, [again], [line(thread), line(next)], "after the new stop");
	});

	it("comes with a steer of the orchestrator that reaches the lead", { timeout: TIMEOUT }, async () => {
		const h = await open();
		await h.stop(B, NEEDS_HUMAN);
		const answer = { childId: B, text: "Use the session store." };
		expect(await h.orchestratorSteer({ ...answer, followsD1: false })).toContain("Steer outcome: sent");
		const thread = await post(h, "after the answer");
		await expectSteers(h, [answer, line(thread)]);
		expect(await items(h)).toEqual([]);
	});

	it("does not come with a steer that the route refuses", { timeout: TIMEOUT }, async () => {
		const h = await open();
		await h.stop(B, NEEDS_HUMAN);
		h.route.answer = "refused";
		const answer = { childId: B, text: "Use the session store." };
		await h.orchestratorSteer({ ...answer, followsD1: false });
		const thread = await post(h, "after the refused steer");
		await expectHeld(h, [thread], [answer]);
	});

	it("is kept across a restart", { timeout: TIMEOUT }, async () => {
		const h = await open();
		await h.stop(B, NEEDS_HUMAN);
		const thread = await post(h, "first");
		const [item] = await expectHeld(h, [thread]);
		await pressItem(h.oversight, item!.actionHash, "allow");
		await expectSteers(h, [line(thread)]);
		await h.close();
		const next = await open(h.store, testClock(START + 60_000));
		const fresh = await post(next, "after the restart");
		await expectSteers(next, [line(fresh)], "with no press");
		expect(await items(next)).toEqual([]);
	});
});

describe("a lead that does not wait", () => {
	it("gets the steer with no press when it never stopped, and after a stop with needs_human false, also after a restart", { timeout: TIMEOUT }, async () => {
		const h = await open();
		const first = await post(h, "never stopped");
		await expectSteers(h, [line(first)]);
		await h.stop(B, NOT_WAITING);
		const second = await post(h, "turn end");
		await expectSteers(h, [line(first), line(second)]);
		expect(await items(h)).toEqual([]);
		await h.close();
		const next = await open(h.store, testClock(START + 60_000));
		const third = await post(next, "after the restart");
		await expectSteers(next, [line(third)]);
		expect(await items(next)).toEqual([]);
	});
});

/** Run the killable host to its SIGKILL, and give what it printed: each steer that it sent. */
async function killedHost(store: string, mode: "read" | "reading"): Promise<string> {
	const resolveTs = `data:text/javascript,import{registerHooks}from"node:module";registerHooks({resolve(s,c,next){try{return next(s,c)}catch(e){if(s.startsWith("."))return next(s+".ts",c);throw e}}})`;
	const child = spawn(process.execPath, ["--import", resolveTs, join(import.meta.dirname, "killable_waiting_host.ts"), store, mode], { stdio: ["ignore", "pipe", "pipe"], timeout: 60_000 });
	let output = "";
	child.stdout.on("data", (chunk: Buffer) => (output += chunk));
	child.stderr.on("data", (chunk: Buffer) => (output += chunk));
	const signal = await new Promise<NodeJS.Signals | null>((resolve) => child.once("close", (_code, ended) => resolve(ended)));
	expect(output, "the host reached its kill").toContain("DYING");
	expect(signal, output).toBe("SIGKILL");
	return output;
}

describe("a waiting lead after a host kill", () => {
	it("still waits: the next post asks the engineer", { timeout: TIMEOUT }, async () => {
		const store = storeFile();
		expect(await killedHost(store, "read"), "the dead host sent no steer").not.toContain("STEER ");
		const next = await open(store, testClock(START + 60_000));
		const thread = await post(next, "after the kill");
		await expectHeld(next, [thread]);
	});

	it("whose read was cut off holds nothing: its steer went during the read, goes once, and the next one needs no press", { timeout: TIMEOUT }, async () => {
		const store = storeFile();
		expect(await killedHost(store, "reading"), "the steer of the dead host").toContain(`STEER {"childId":"${B}"`);
		const next = await open(store, testClock(START + 60_000));
		await expectSteers(next, [], "of the steer of the dead host");
		const fresh = await post(next, "after the kill");
		await expectSteers(next, [line(fresh)], "of a new post");
		expect(await items(next)).toEqual([]);
	});
});
