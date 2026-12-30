import { setTimeout as pause } from "node:timers/promises";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { webPageState } from "../engineer_channels/web_page_state.ts";
import { LEADS, startSteerHost } from "../board_wake/steer_scene.ts";
import { startWaitingHost } from "../board_wake/waiting_scene.ts";
import { testClock, type WakeHost } from "../board_wake/wake_host.ts";
import { storeFile as wakeStore } from "../board_wake/wake_scene.ts";
import { STEER_RESULT } from "../steer_delivery/steer_tool.ts";
import { type AskItem, escalatingModel } from "../test_support/escalation_modules.ts";
import { GOAL_INTRO } from "../test_support/goal_model.ts";
import { CHILD_ID } from "../test_support/steer_gate_modules.ts";
import { fakeTelegramApi } from "../test_support/telegram_channel_modules.ts";
import { expectSoon, openJobHost } from "../test_support/telegram_delivery_modules.ts";

// Slice 20: an answer of the orchestrator that starts with `Escalate:` opens one question item. The team lead comes from the input that the
// answer replies to: a stop, or the post of a blocker. A steer whose text is an escalation sends nothing and opens a question item.

const SCENE = { timeout: 90_000 };
const [A, B] = LEADS;
const GOAL = "make the reader queue tests pass";
// A real wait: a test that shows that nothing opens has no event to wait for.
const quiet = () => pause(700);

let dir: string;
let storeFile: string;
const hosts: { close(): Promise<void> }[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "escalation-watch-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const host of hosts.splice(0)) await host.close();
	await rm(dir, { recursive: true, force: true });
});

async function openHost(answers: (index: number) => string = () => "Heard") {
	const o = await openJobHost({ storeFile, api: fakeTelegramApi().api, allow: new Set(), onStop: () => "Heard", models: escalatingModel({ stop: (_stop, index) => answers(index) }) });
	hosts.push(o);
	const items = async () => (await o.state()).attention as unknown as AskItem[];
	const itemsAfter = async (count: number, what: string) => {
		await expectSoon(items, (found) => found.length >= count, what);
		await quiet();
		const found = await items();
		expect(found, what).toHaveLength(count);
		return found.toSorted((a, b) => a.number! - b.number!);
	};
	const said = (text: string) =>
		expectSoon(
			() => o.state(),
			(state) => state.messages.some((message) => message.kind === "orchestrator-to-engineer" && message.text.includes(text)),
			`the answer "${text}" is in the conversation`,
		);
	const startJob = async () => {
		await o.write(`${GOAL_INTRO}${GOAL}`, "goal");
		await expectSoon(async () => o.fake.started, (started) => started.length === 1, "the job started");
	};
	return { ...o, items, itemsAfter, said, startJob };
}

describe("an Escalate: answer of the orchestrator", SCENE, () => {
	it("to a stop opens one question item for that team lead, with a number, a time, and the answer, and tells the engineer once", async () => {
		const h = await openHost(() => "Escalate: which store keeps the marks-11aa?");
		await h.startJob();
		await h.fake.stop("m4");
		const [item] = await h.itemsAfter(1, "one item for the escalation");
		expect(item).toMatchObject({ kind: "question", childId: CHILD_ID });
		expect(item!.text).toContain("which store keeps the marks-11aa?");
		expect(item!.number).toBeGreaterThan(0);
		expect(item!.time).toBeGreaterThan(Date.now() - 60_000);
		expect(h.notifications.sent).toEqual([expect.objectContaining({ kind: "question", actionHash: item!.actionHash })]);
		expect((await h.state()).teamLeads[0]).toMatchObject({ openItems: 1, status: "needs you" });
		expect(h.fake.steered).toEqual([]);
	});

	it("opens one item for each escalation, also for two with the same text", async () => {
		const h = await openHost(() => "Escalate: which store-22bb?");
		await h.startJob();
		await h.fake.stop("m4");
		await h.itemsAfter(1, "the first escalation");
		await h.laterStop();
		const found = await h.itemsAfter(2, "the second escalation");
		expect(found.map((item) => item.number)).toEqual([1, 2]);
		expect(h.notifications.sent).toHaveLength(2);
	});

	it("to an input of the engineer opens an item that names no team lead", async () => {
		const h = await openHost();
		await h.write("ASK_ME Escalate: which budget-33cc?", "ask");
		const [item] = await h.itemsAfter(1, "the item of the escalation");
		expect(item).toMatchObject({ kind: "question" });
		expect(item).not.toHaveProperty("childId");
		expect(item!.text).toContain("which budget-33cc?");
	});

	it("opens no item for an answer that only holds the word later, or for an input of the engineer that starts with it", async () => {
		const h = await openHost((index) => (index === 0 ? "The team lead wrote: Escalate: no-44dd" : "Escalate: yes-55ee"));
		await h.startJob();
		await h.fake.stop("m4");
		await h.said("no-44dd");
		await h.write("Escalate: my own words-66ff", "own");
		await quiet();
		expect(await h.items()).toEqual([]);
		// Positive control: the same host opens an item for a real escalation.
		await h.laterStop();
		const [item] = await h.itemsAfter(1, "the real escalation");
		expect(item!.text).toContain("yes-55ee");
	});

	it("keeps one item over a restart of the host, and tells the engineer no second time", async () => {
		const first = await openHost(() => "Escalate: which store-77aa?");
		await first.startJob();
		await first.fake.stop("m4");
		const [item] = await first.itemsAfter(1, "the item before the restart");
		await first.close();
		const again = await openHost();
		await quiet();
		expect((await again.items()).map(({ actionHash, number }) => ({ actionHash, number }))).toEqual([{ actionHash: item!.actionHash, number: item!.number }]);
		expect(again.notifications.sent).toEqual([]);
		// The watch still runs after the restart.
		await again.write("ASK_ME Escalate: which budget-88bb?", "after");
		await again.itemsAfter(2, "an escalation after the restart");
	});

	it("opens the item after a restart when the host stopped between the answer and the item", async () => {
		let dying = false;
		const clock = {
			// The host asks for the time of an item inside the commit that opens it. So that commit fails, as at a stop of the host.
			now: () => {
				if (dying && new Error().stack!.includes("open_ask.ts")) throw new Error("the host stopped");
				return Date.now();
			},
			setTimer: (run: () => unknown, ms: number) => {
				const timer = setTimeout(run, ms);
				return () => clearTimeout(timer);
			},
		};
		const first = await openJobHost({ storeFile, api: fakeTelegramApi().api, allow: new Set(), onStop: () => "Heard", models: escalatingModel({ stop: () => "Escalate: which store-ab12?" }), clock });
		hosts.push(first);
		await first.write(`${GOAL_INTRO}${GOAL}`, "goal");
		await expectSoon(async () => first.fake.started, (started) => started.length === 1, "the job started");
		dying = true;
		await first.fake.stop("m4");
		await expectSoon(
			() => first.state(),
			(state) => state.messages.some((message) => message.kind === "orchestrator-to-engineer" && message.text.includes("which store-ab12?")),
			"the answer is committed",
		);
		await quiet();
		expect((await first.state()).attention).toEqual([]);
		await first.close();
		const again = await openHost();
		const [item] = await again.itemsAfter(1, "the item of the answer that the first host did not turn into an item");
		expect(item).toMatchObject({ kind: "question", childId: CHILD_ID });
		expect(item!.text).toContain("which store-ab12?");
		expect(again.notifications.sent).toHaveLength(1);
	});

	it("does not open an answered item again after a restart", async () => {
		const first = await openHost(() => "Escalate: which store-99cc?");
		await first.startJob();
		await first.fake.stop("m4");
		const [item] = await first.itemsAfter(1, "the item");
		expect((await first.post("/api/answer", { text: "the session store", requestId: "a1", childId: CHILD_ID, itemNumber: item!.number })).status).toBe(200);
		await first.itemsAfter(0, "the answer closed the item");
		await first.close();
		const again = await openHost();
		await quiet();
		expect(await again.items()).toEqual([]);
	});
});

/** A steer host whose orchestrator answers each blocker with an escalation that names the thread. */
async function openBlockers() {
	const clock = testClock();
	const file = wakeStore();
	const threadOf = (input: string) => /thread="([^"]*)"/.exec(input)![1]!;
	const h = await startSteerHost(file, clock, { models: escalatingModel({ board: (input) => `Escalate: the retry rule of thread ${threadOf(input)}` }) });
	onTestFinished(() => h.close());
	const items = async () => (await webPageState(h.oversight, file)).attention as unknown as AskItem[];
	const settle = async (count: number) => {
		clock.advance(5000);
		for (let i = 0; i < 150 && (await items()).length < count; i++) {
			await pause(20);
			clock.advance(0);
		}
		await quiet();
		return items();
	};
	return { ...h, items, settle };
}

const raise = (h: WakeHost, childId: string, problem: string) => h.call(childId, { action: "raise_blocker", problem, tried: "a lock", need: "the retry rule" });

describe("an Escalate: answer to a blocker", SCENE, () => {
	it("opens a question item for the team lead that raised that blocker, and sends no steer", async () => {
		const h = await openBlockers();
		await raise(h, B, "the queue of B drops an item");
		const found = await h.settle(1);
		expect(found.map(({ kind, childId }) => ({ kind, childId }))).toEqual([{ kind: "question", childId: B }]);
		await raise(h, A, "the queue of A drops an item");
		const both = await h.settle(2);
		expect(both.map((item) => item.childId).sort()).toEqual([A, B]);
		for (const item of both) {
			const thread = (await h.posts()).find((post) => post.text.includes(`queue of ${item.childId === A ? "A" : "B"} drops`))!.threadId;
			expect(item.text).toContain(thread);
		}
		expect(h.steers).toEqual([]);
	});
});

describe("a steer of the orchestrator whose text is an escalation", SCENE, () => {
	it("sends nothing to the team lead and opens one question item for it, where the gate lets an ordinary steer pass", async () => {
		const clock = testClock();
		const file = wakeStore();
		const h = await startSteerHost(file, clock);
		onTestFinished(() => h.close());
		const items = async () => (await webPageState(h.oversight, file)).attention as unknown as AskItem[];
		expect(await h.orchestratorSteer({ childId: A, text: "Use the session store." })).toContain(STEER_RESULT.sent);
		expect(h.steers).toHaveLength(1);
		const result = await h.orchestratorSteer({ childId: A, text: "  Escalate: ask the engineer for the key-12ab" });
		expect(result).not.toContain(STEER_RESULT.sent);
		await quiet();
		expect(h.steers).toHaveLength(1);
		expect((await items()).map(({ kind, childId }) => ({ kind, childId }))).toEqual([{ kind: "question", childId: A }]);
		expect((await items())[0]!.text).toContain("key-12ab");
	});

	it("starts no stopped team lead", async () => {
		const clock = testClock();
		const file = wakeStore();
		const h = await startWaitingHost(file, clock);
		onTestFinished(() => h.close());
		h.route.stopped.add(A);
		h.route.stopped.add(B);
		await h.orchestratorSteer({ childId: B, text: "Escalate: ask the engineer for the key-34cd" });
		await quiet();
		expect(h.route.restarts).toEqual([]);
		expect(h.steers).toEqual([]);
		expect((await webPageState(h.oversight, file)).attention.map((item) => item.childId)).toEqual([B]);
		// Positive control: an ordinary steer starts its stopped lead.
		await h.orchestratorSteer({ childId: A, text: "Use the session store." });
		expect(h.route.restarts).toEqual([A]);
	});
});
