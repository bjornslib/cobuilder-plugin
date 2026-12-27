import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type PressDecision, pressItem } from "../engineer_channels/engineer_press.ts";
import { corePolicyData, editByHand } from "../test_support/policy_source_modules.ts";
import { toolResultTexts } from "../test_support/oversight_modules.ts";
import { context, isIdle, textsOf, waitUntil } from "../test_support/transcript_reader.ts";
import { seedThread } from "./board_scene.ts";
import { attentionItems, heldPosts, type PostHost, postCall, savedPosts, startPostHost } from "./post_scene.ts";

// Slice 8 of priority-dev-board: a host restart posts nothing twice. A child process runs the live host and dies by SIGKILL;
// the test process then opens the same store with a new host.

const TEXT = "Use the new parser for the queue reader.";
const SCRIPT = join(import.meta.dirname, "killable_post_host.ts");
const TIMEOUT = 90_000;
// `core` imports its files with no extension. Vitest resolves that and plain Node does not, so the child adds ".ts" itself.
const RESOLVE_TS = `data:text/javascript,import{registerHooks}from"node:module";registerHooks({resolve(s,c,next){try{return next(s,c)}catch(e){if(s.startsWith("."))return next(s+".ts",c);throw e}}})`;

let dir: string;
let storeFile: string;
const open: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "board-post-restart-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	// A host with a hung commit never closes, so the close is bounded too.
	for (const harness of open.splice(0)) await within(3_000, harness.close(context));
	await rm(dir, { recursive: true, force: true });
});

type Point = "before-commit" | "after-commit";
type Held = { number: number; actionHash: string };

/**
 * Run the child until it is dead by SIGKILL: by its own kill point, or by this process once it prints READY.
 * Returns the held post that it printed, if it held one.
 */
type Scenario = "tool" | "allow-press" | "held" | "denied" | "deny-press" | "holding" | "holding-denied" | "holding-allowed" | "holding-allow-press";

async function killedHost(scenario: Scenario, point?: Point): Promise<Held> {
	const child = spawn(process.execPath, ["--import", RESOLVE_TS, SCRIPT, storeFile, scenario, ...(point === undefined ? [] : [point])], {
		stdio: ["ignore", "pipe", "pipe"],
		env: { ...process.env, POST_TEXT: TEXT },
	});
	let output = "";
	child.stdout.on("data", (chunk: Buffer) => {
		output += chunk.toString();
		if (/^READY$/m.test(output)) child.kill("SIGKILL");
	});
	child.stderr.on("data", (chunk: Buffer) => {
		output += chunk.toString();
	});
	const timer = setTimeout(() => child.kill("SIGTERM"), 60_000);
	const signal = await new Promise<NodeJS.Signals | null>((resolve) => child.once("close", (_code, ended) => resolve(ended)));
	clearTimeout(timer);
	expect(signal, output).toBe("SIGKILL");
	const item = /^ITEM (\d+) (\S+)$/m.exec(output);
	return { number: Number(item?.[1]), actionHash: item?.[2] ?? "" };
}

async function restart(): Promise<PostHost> {
	const h = await startPostHost(storeFile);
	open.push(h.harness);
	return h;
}

const added = async (h: PostHost) => (await savedPosts(h)).filter((post) => post.text === TEXT);

/** The tool results of the orchestrator, once the interrupted turn ran to its end. */
async function finishedTurn(h: PostHost): Promise<string[]> {
	await waitUntil(
		async () => (await toolResultTexts(h.harness, h.orchestratorId)).length > 0 && (await isIdle(h.harness, h.orchestratorId)),
		(done) => done,
		20_000,
	);
	return toolResultTexts(h.harness, h.orchestratorId);
}

// A real wait: the tests assert that nothing more arrives, and the live host gives no signal for that.
const settle = () => {
	const { promise, resolve } = Promise.withResolvers<void>();
	setTimeout(resolve, 500);
	return promise;
};

/** The value of `work`, or "no answer" after `ms`, so a host that hangs fails an assertion and not the test clock. */
function within<T>(ms: number, work: Promise<T>): Promise<T | "no answer"> {
	const { promise, resolve } = Promise.withResolvers<"no answer">();
	const timer = setTimeout(resolve, ms, "no answer");
	return Promise.race([work, promise]).finally(() => clearTimeout(timer));
}

const press = (h: PostHost, actionHash: string, decision: PressDecision) => within(10_000, pressItem(h.host as unknown as Parameters<typeof pressItem>[0], actionHash, decision));

const toldAbout = async (h: PostHost, number: number) => (await textsOf(h.harness, h.orchestratorId, "user")).filter((text) => text.includes(`#${number}`));

describe("a host kill during board_post", () => {
	it("after the board commit: the post is on the board once, and the orchestrator does not get an error", { timeout: TIMEOUT }, async () => {
		await killedHost("tool", "after-commit");
		const h = await restart();
		const results = await finishedTurn(h);
		await settle();
		expect(await added(h)).toHaveLength(1);
		expect(results).toHaveLength(1);
		expect(results[0]).not.toMatch(/nothing was posted|already used/i);
		expect(attentionItems(h)).toEqual([]);
	});

	it("before the board commit: the rerun posts once, or the orchestrator is told that it was not posted", { timeout: TIMEOUT }, async () => {
		await killedHost("tool", "before-commit");
		const h = await restart();
		const results = await finishedTurn(h);
		await settle();
		expect(results).toHaveLength(1);
		const posts = await added(h);
		if (posts.length === 0) expect(results[0]).toMatch(/not posted|nothing was posted|interrupted/i);
		else expect(posts).toHaveLength(1);
	});

	// The answer switch goes off while the host is down, so the gate would now hold the post that is already on the board.
	it("after the board commit, with the answers switched off before the restart: no second held post of the same text", { timeout: TIMEOUT }, async () => {
		await killedHost("tool", "after-commit");
		const file = corePolicyData();
		editByHand(`${storeFile}.policy.json`, { ...file, rules: file.rules.map((rule) => (rule.id === "orchestrator-reply" ? { ...rule, verdict: "ASK" } : rule)) });
		const h = await restart();
		const results = await finishedTurn(h);
		await settle();
		expect(await added(h)).toHaveLength(1);
		expect(attentionItems(h), "an Allow on this item would post a second time").toEqual([]);
		expect(results[0]).not.toMatch(/nothing was posted/i);
	});
});

describe("a host kill during an Allow press", () => {
	it.each<Point>(["before-commit", "after-commit"])("%s: after a restart and a second press, one post, the item closed, the orchestrator told once", { timeout: TIMEOUT }, async (point) => {
		const held = await killedHost("allow-press", point);
		const h = await restart();
		// The press task may run again by itself. Give it the time to, so the second press meets a settled host.
		await waitUntil(
			() => added(h),
			(posts) => posts.length > 0,
			3_000,
		);
		await press(h, held.actionHash, "allow");
		await settle();
		expect(await added(h)).toHaveLength(1);
		expect(attentionItems(h)).toEqual([]);
		expect(heldPosts(h)).toEqual([expect.objectContaining({ actionHash: held.actionHash, state: "posted" })]);
		expect(await toldAbout(h, held.number)).toHaveLength(1);
	});
});

describe("a host restart and a held post", () => {
	it("keeps the held post, which an Allow then posts once", { timeout: TIMEOUT }, async () => {
		const held = await killedHost("held");
		const h = await restart();
		await settle();
		expect(await added(h)).toEqual([]);
		expect(attentionItems(h)).toEqual([expect.objectContaining({ actionHash: held.actionHash })]);
		expect(await press(h, held.actionHash, "allow")).toBe("sent");
		await settle();
		expect(await added(h)).toHaveLength(1);
		expect(attentionItems(h)).toEqual([]);
		expect(await toldAbout(h, held.number)).toHaveLength(1);
	});

	it("keeps a denied post denied", { timeout: TIMEOUT }, async () => {
		const held = await killedHost("denied");
		const h = await restart();
		expect(await press(h, held.actionHash, "allow")).toBe("unknown");
		await settle();
		expect(await added(h)).toEqual([]);
		expect(attentionItems(h)).toEqual([]);
		expect(heldPosts(h)).toEqual([expect.objectContaining({ actionHash: held.actionHash, state: "denied" })]);
	});
});

/** The engineer switches the answers on while the host is down, so the gate would now allow the post. */
const answersOn = () => editByHand(`${storeFile}.policy.json`, corePolicyData());

// The host dies after the post is held and before the tool result is recorded, so the call runs again.
describe("a rerun of a board_post call that had held its post", () => {
	it("with the answers switched on: posts once and closes the item, so an Allow posts nothing more", { timeout: TIMEOUT }, async () => {
		const held = await killedHost("holding");
		answersOn();
		const h = await restart();
		await finishedTurn(h);
		expect(await press(h, held.actionHash, "allow")).toBe("unknown");
		await settle();
		expect(await added(h)).toHaveLength(1);
		expect(attentionItems(h)).toEqual([]);
		expect(heldPosts(h)).toEqual([expect.objectContaining({ actionHash: held.actionHash, state: "posted" })]);
	});

	it.each(["on", "off"])("after a Deny, with the answers %s: posts nothing, opens no item, and tells the orchestrator it was denied", { timeout: TIMEOUT }, async (answers) => {
		const held = await killedHost("holding-denied");
		if (answers === "on") answersOn();
		const h = await restart();
		const results = await finishedTurn(h);
		await settle();
		expect(await added(h)).toEqual([]);
		expect(attentionItems(h)).toEqual([]);
		expect(heldPosts(h)).toEqual([expect.objectContaining({ actionHash: held.actionHash, state: "denied" })]);
		expect(results[0]).toMatch(/denied/i);
		expect(await toldAbout(h, held.number)).toHaveLength(1);
	});

	it.each(["on", "off"])("after an Allow posted it, with the answers %s: no second post and no new item", { timeout: TIMEOUT }, async (answers) => {
		await killedHost("holding-allowed");
		if (answers === "on") answersOn();
		const h = await restart();
		const results = await finishedTurn(h);
		await settle();
		expect(await added(h)).toHaveLength(1);
		expect(attentionItems(h)).toEqual([]);
		expect(results[0]).not.toMatch(/nothing was posted/i);
	});

	it("while the press task of an Allow has not posted yet, with the answers on: one post", { timeout: TIMEOUT }, async () => {
		const held = await killedHost("holding-allow-press", "before-commit");
		answersOn();
		const h = await restart();
		await finishedTurn(h);
		await waitUntil(
			() => toldAbout(h, held.number),
			(told) => told.length > 0,
			10_000,
		);
		await settle();
		expect(await added(h)).toHaveLength(1);
		expect(attentionItems(h)).toEqual([]);
	});
});

describe("a host kill between a Deny and the telling", () => {
	it("tells the orchestrator once, also after a further restart", { timeout: TIMEOUT }, async () => {
		const held = await killedHost("deny-press");
		const first = await restart();
		await waitUntil(
			() => toldAbout(first, held.number),
			(told) => told.length > 0,
			5_000,
		);
		await settle();
		await first.harness.close(context);
		open.length = 0;
		const h = await restart();
		await settle();
		const told = await toldAbout(h, held.number);
		expect(told).toHaveLength(1);
		expect(told[0]).toMatch(/denied/i);
		expect(await added(h)).toEqual([]);
	});
});

/** A host in this process with one held post, and its open item. */
async function heldHere(threadOfPost?: string) {
	const h = await startPostHost(storeFile);
	open.push(h.harness);
	const { threadId } = await seedThread(h.harness, h.orchestratorId);
	await h.policy.setAnswers(false, "engineer");
	await postCall(h, { action: "reply", thread_id: threadOfPost ?? threadId, text: TEXT });
	return { h, item: attentionItems(h)[0] as unknown as Held };
}

describe("an allowed post that is not posted", () => {
	it("tells the orchestrator that an aborted press posted nothing, and not that the board refused it", { timeout: TIMEOUT }, async () => {
		const { h, item } = await heldHere();
		// The press task aborts itself before its board commit, and waits for the abort to reach it.
		h.host.boardPress.definition.phases.post = async (task, runtime) => {
			void h.harness.abortTask(task.id, context);
			await new Promise((_resolve, reject) => runtime.signal.addEventListener("abort", () => reject(runtime.signal.reason), { once: true }));
		};

		expect(await press(h, item.actionHash, "allow")).not.toBe("sent");
		await settle();

		expect(await added(h)).toEqual([]);
		expect(attentionItems(h)).toEqual([]);
		expect(heldPosts(h)[0]?.state).not.toBe("posted");
		const told = await toldAbout(h, item.number);
		expect(told).toHaveLength(1);
		expect(told[0]).toMatch(/abort/i);
		expect(told[0]).toMatch(/nothing was posted/i);
		expect(told[0]).not.toMatch(/refused/i);
	});

	it("tells the orchestrator that the board refused a post that Board faults, with the reason", { timeout: TIMEOUT }, async () => {
		const { h, item } = await heldHere("no-such-thread");
		expect(await press(h, item.actionHash, "allow")).toBe("error");
		await settle();
		const told = await toldAbout(h, item.number);
		expect(told).toHaveLength(1);
		expect(told[0]).toMatch(/board refused the post, so nothing was posted: \S/);
	});
});
