import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type PressDecision, pressItem } from "../engineer_channels/engineer_press.ts";
import { webPageState } from "../engineer_channels/web_page_state.ts";
import { HeldPosts } from "./held_post.ts";
import { createTelegramOutbox } from "../telegram_delivery/telegram_outbox.ts";
import { CHILD_ID, REPLY_TEXT } from "../test_support/steer_gate_modules.ts";
import { context, textsOf, waitUntil } from "../test_support/transcript_reader.ts";
import { familyMember, orchestratorCall, seedThread } from "./board_scene.ts";
import { attentionItems, heldPosts, type PostHost, postCall, replyAtStop, savedPosts, startPostHost } from "./post_scene.ts";

// Slice 7 of priority-dev-board: an Allow press posts the held post of the orchestrator, once.

const TEXT = "Use the new parser for the queue reader.";
// A real wait: the tests assert that no further input arrives, and the live host gives no signal for that.
const settle = () => {
	const { promise, resolve } = Promise.withResolvers<void>();
	setTimeout(resolve, 300);
	return promise;
};

let dir: string;
let storeFile: string;
const open: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "held-post-press-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const harness of open.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

type Scene = { h: PostHost; threadId: string; member: string };

/** A host with one seeded thread, a second member of the board family, and the answer switch off, so each post is held. */
async function scene(): Promise<Scene> {
	const h = await startPostHost(storeFile);
	open.push(h.harness);
	const { threadId } = await seedThread(h.harness, h.orchestratorId);
	const { address } = await familyMember(h);
	await h.policy.setAnswers(false, "engineer");
	return { h, threadId, member: address };
}

type Args = Record<string, unknown>;
type ArgsOf = (s: Scene) => Args;

const reply: ArgsOf = (s) => ({ action: "reply", thread_id: s.threadId, text: TEXT, agents_to_notify: [s.member] });

const ACTIONS: [string, ArgsOf][] = [
	["a post in a new channel", (s) => ({ action: "post", new_channel_name: "decisions", text: TEXT, agents_to_notify: [s.member] })],
	["a post in an existing channel", (s) => ({ action: "post", channel_name: "findings", text: TEXT, agents_to_notify: [s.member] })],
	["a reply", reply],
	["a set_status", (s) => ({ action: "set_status", thread_id: s.threadId, status: "completed", comment: TEXT })],
];

/** Make one held post, and give its open item. */
async function held(s: Scene, args: Args) {
	await postCall(s.h, args);
	const item = attentionItems(s.h).find((found) => found.childId === undefined);
	if (item === undefined) throw new Error("The call held no post");
	return item as typeof item & { number: number };
}

const press = (s: Scene, actionHash: string, decision: PressDecision) => pressItem(s.h.host as unknown as Parameters<typeof pressItem>[0], actionHash, decision);

const inputsOf = (s: Scene) => textsOf(s.h.harness, s.h.orchestratorId, "user");

/** The inputs of the orchestrator since `before`, after the host had time to admit every one of them. */
async function newInputs(s: Scene, before: number): Promise<string[]> {
	await settle();
	return (await inputsOf(s)).slice(before);
}

const added = async (s: Scene) => (await savedPosts(s.h)).filter((post) => post.text === TEXT);

describe("Allow on a held board post", () => {
	it.each(ACTIONS)("posts %s once as /root, closes the item, and tells the orchestrator once", async (name, argsOf) => {
		const s = await scene();
		const item = await held(s, argsOf(s));
		const posts = (await savedPosts(s.h)).length;
		const inputs = (await inputsOf(s)).length;

		expect(await press(s, item.actionHash, "allow")).toBe("sent");

		const saved = await added(s);
		expect(saved).toEqual([expect.objectContaining({ author: "/root", channel: name === "a post in a new channel" ? "decisions" : "findings" })]);
		expect(await savedPosts(s.h)).toHaveLength(posts + 1);
		if (name.startsWith("a post")) expect(saved[0]?.threadId).not.toBe(s.threadId);
		else expect(saved[0]?.threadId).toBe(s.threadId);
		if (name === "a set_status") expect((await orchestratorCall(s.h, { action: "read_thread", thread_id: s.threadId })).text).toContain("completed");
		expect(attentionItems(s.h)).toEqual([]);
		expect(heldPosts(s.h)).toEqual([expect.objectContaining({ actionHash: item.actionHash, state: "posted" })]);
		const told = (await newInputs(s, inputs)).filter((text) => text.includes(`#${item.number}`));
		expect(told).toHaveLength(1);
	});

	it("posts nothing more on a second press", async () => {
		const s = await scene();
		const item = await held(s, reply(s));
		const inputs = (await inputsOf(s)).length;
		expect(await press(s, item.actionHash, "allow")).toBe("sent");
		expect(await press(s, item.actionHash, "allow")).toBe("unknown");
		expect(await press(s, item.actionHash, "deny")).toBe("unknown");
		expect(await added(s)).toHaveLength(1);
		expect(await newInputs(s, inputs)).toHaveLength(1);
		expect(heldPosts(s.h)).toEqual([expect.objectContaining({ state: "posted" })]);
	});

	it("posts once when two Allow presses run at the same time", async () => {
		const s = await scene();
		const item = await held(s, reply(s));
		const inputs = (await inputsOf(s)).length;
		const outcomes = await Promise.all([press(s, item.actionHash, "allow"), press(s, item.actionHash, "allow")]);
		expect(outcomes.filter((outcome) => outcome === "sent")).toHaveLength(1);
		expect(["unknown", "duplicate"]).toContain(outcomes.find((outcome) => outcome !== "sent"));
		expect(await added(s)).toHaveLength(1);
		expect(await newInputs(s, inputs)).toHaveLength(1);
		expect(attentionItems(s.h)).toEqual([]);
	});

	it("lets only one of an Allow and a Deny at the same time take effect", async () => {
		const s = await scene();
		const item = await held(s, reply(s));
		const inputs = (await inputsOf(s)).length;
		const [allowed, denied] = await Promise.all([press(s, item.actionHash, "allow"), press(s, item.actionHash, "deny")]);
		expect([
			["sent", "unknown"],
			["unknown", "denied"],
		]).toContainEqual([allowed, denied]);
		expect(await added(s)).toHaveLength(allowed === "sent" ? 1 : 0);
		expect(heldPosts(s.h)).toEqual([expect.objectContaining({ state: allowed === "sent" ? "posted" : "denied" })]);
		expect(await newInputs(s, inputs)).toHaveLength(1);
	});

	it("posts the same post again when it was held again after an Allow, and tells the orchestrator again", async () => {
		const s = await scene();
		const first = await held(s, reply(s));
		expect(await press(s, first.actionHash, "allow")).toBe("sent");
		const second = await held(s, reply(s));
		const inputs = (await inputsOf(s)).length;
		expect(await press(s, second.actionHash, "allow")).toBe("sent");
		expect(await added(s)).toHaveLength(2);
		expect((await newInputs(s, inputs)).filter((text) => text.includes(`#${second.number}`))).toHaveLength(1);
		expect(attentionItems(s.h)).toEqual([]);
	});
});

describe("Allow on a held board post that Board refuses", () => {
	const REFUSED: [string, ArgsOf, string][] = [
		["an unknown thread", () => ({ action: "reply", thread_id: "no-such-thread", text: TEXT }), ""],
		["an unknown agent to notify", (s) => ({ action: "reply", thread_id: s.threadId, text: TEXT, agents_to_notify: ["/root/nobody"] }), "/root/nobody"],
	];

	it.each(REFUSED)("with %s: gives error, posts nothing, closes the item, and says why", async (_name, argsOf, reason) => {
		const s = await scene();
		const item = await held(s, argsOf(s));
		const posts = await savedPosts(s.h);
		const inputs = (await inputsOf(s)).length;

		expect(await press(s, item.actionHash, "allow")).toBe("error");

		expect(await savedPosts(s.h)).toEqual(posts);
		expect(attentionItems(s.h), "no stuck item").toEqual([]);
		expect(heldPosts(s.h)[0]?.state).not.toBe("posted");
		const told = (await newInputs(s, inputs)).filter((text) => text.includes(`#${item.number}`));
		expect(told).toHaveLength(1);
		expect(told[0]).toContain(reason);
		expect(await press(s, item.actionHash, "allow")).toBe("unknown");
		expect(await savedPosts(s.h)).toEqual(posts);
	});
});

describe("presses that post nothing", () => {
	it("posts nothing on Deny, nor on an Allow after it", async () => {
		const s = await scene();
		const item = await held(s, reply(s));
		const posts = await savedPosts(s.h);
		expect(await press(s, item.actionHash, "deny")).toBe("denied");
		expect(await press(s, item.actionHash, "allow")).toBe("unknown");
		await settle();
		expect(await savedPosts(s.h)).toEqual(posts);
		expect(heldPosts(s.h)).toEqual([expect.objectContaining({ state: "denied" })]);
	});

	it("posts nothing for an unknown action hash, and keeps the held item", async () => {
		const s = await scene();
		await held(s, reply(s));
		const posts = await savedPosts(s.h);
		expect(await press(s, "action-hash-of-no-item", "allow")).toBe("unknown");
		await settle();
		expect(await savedPosts(s.h)).toEqual(posts);
		expect(attentionItems(s.h)).toHaveLength(1);
	});
});

describe("a press on the leftover item of a decided post", () => {
	const CASES = (["posted", "denied"] as const).flatMap((state) => (["allow", "deny"] as const).map((decision) => [decision, state] as const));

	it.each(CASES)("%s on a %s post closes the item and posts nothing", async (decision, state) => {
		const s = await scene();
		const item = await held(s, reply(s));
		await s.h.harness.commit(async (tx) => {
			(await tx.doc(HeldPosts, item.actionHash, { actionHash: item.actionHash, args: { action: "reply" }, state: "held" })).state = state;
		}, context);
		const posts = await savedPosts(s.h);
		const inputs = (await inputsOf(s)).length;

		expect(await press(s, item.actionHash, decision)).toBe("unknown");

		expect(attentionItems(s.h)).toEqual([]);
		expect(await newInputs(s, inputs)).toEqual([]);
		expect(await savedPosts(s.h)).toEqual(posts);
		expect(heldPosts(s.h)).toEqual([expect.objectContaining({ state })]);
	});
});

describe("Allow on a steer item beside a held post", () => {
	it("sends the steer as before, and posts it in the lead thread only", async () => {
		const s = await scene();
		const boardItem = await held(s, reply(s));
		await replyAtStop(s.h);
		const steer = attentionItems(s.h).find((item) => item.childId === CHILD_ID);
		const posts = await savedPosts(s.h);
		expect(await press(s, steer?.actionHash ?? "", "allow")).toBe("sent");
		expect(s.h.fake.steered.map(({ childId, text }) => ({ childId, text }))).toEqual([{ childId: CHILD_ID, text: REPLY_TEXT }]);
		const after = await savedPosts(s.h);
		expect(after.filter((post) => post.channel !== "leads")).toEqual(posts.filter((post) => post.channel !== "leads"));
		expect(after.filter((post) => post.channel === "leads" && post.text === REPLY_TEXT)).toHaveLength(1);
		expect(after).toHaveLength(posts.length + 1);
		expect(attentionItems(s.h)).toEqual([expect.objectContaining({ actionHash: boardItem.actionHash })]);
	});
});

describe("what the engineer reads on a held post", () => {
	it.each(ACTIONS)("shows %s in full on the web page and on Telegram", async (_name, argsOf) => {
		const s = await scene();
		const args = argsOf(s);
		await held(s, args);
		const parts = [TEXT, (args["new_channel_name"] ?? args["channel_name"] ?? args["thread_id"]) as string, ...((args["agents_to_notify"] as string[] | undefined) ?? [])];
		if (args["status"] !== undefined) parts.push(args["status"] as string);
		const host = s.h.host as unknown as Parameters<typeof webPageState>[0];

		const state = await webPageState(host, storeFile, s.h.policy as unknown as Parameters<typeof webPageState>[2]);
		expect(state.attention).toHaveLength(1);
		for (const part of parts) expect(state.attention[0]?.text).toContain(part);

		const sent: string[] = [];
		const api = { getUpdates: async () => [], sendMessage: async (message: { text: string }) => void sent.push(message.text) };
		const outbox = await createTelegramOutbox({ host, api, log: () => {}, setting: { allJobs: true, username: "engineer" }, answering: () => 0 });
		try {
			await outbox.userWrote("engineer", 7);
			await outbox.notifier.send(s.h.notifications.sent[0] as unknown as Parameters<typeof outbox.notifier.send>[0]);
			await waitUntil(
				async () => sent,
				(texts) => texts.some((text) => text.includes(TEXT)),
			);
			const message = sent.find((text) => text.includes(TEXT));
			for (const part of parts) expect(message).toContain(part);
		} finally {
			await outbox.close();
		}
	});
});
