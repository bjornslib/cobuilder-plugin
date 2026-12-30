import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { corePolicyData, editByHand } from "../test_support/policy_source_modules.ts";
import { TOKEN, TOKEN_NAME } from "../test_support/secret_sharing_modules.ts";
import { CHILD_ID, REPLY_TEXT } from "../test_support/steer_gate_modules.ts";
import { context } from "../test_support/transcript_reader.ts";
import { familyMember, orchestratorCall, seedThread } from "./board_scene.ts";
import { attentionItems, heldPosts, type PostHost, postCall, replyAtStop, savedPosts, startPostHost } from "./post_scene.ts";

// Slice 6 of priority-dev-board: a post of the orchestrator passes the steer gate (kind board-post, rule orchestrator-reply).

const TEXT = "Use the new parser for the queue reader.";

let dir: string;
let storeFile: string;
const open: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "orchestrator-board-post-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const harness of open.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

type Scene = { h: PostHost; threadId: string; member: string };

/** A host with one seeded thread and a second member of the board family. */
async function scene(): Promise<Scene> {
	const h = await startPostHost(storeFile);
	open.push(h.harness);
	const { threadId } = await seedThread(h.harness, h.orchestratorId);
	const { address } = await familyMember(h);
	return { h, threadId, member: address };
}

const ACTIONS: [string, (s: Scene) => Record<string, unknown> & { text?: string; comment?: string }][] = [
	["post", (s) => ({ action: "post", channel_name: "findings", text: TEXT, agents_to_notify: [s.member] })],
	["reply", (s) => ({ action: "reply", thread_id: s.threadId, text: TEXT, agents_to_notify: [s.member] })],
	["set_status", (s) => ({ action: "set_status", thread_id: s.threadId, status: "completed", comment: TEXT })],
];

const setRule = (verdict: string, more: Record<string, unknown> = {}) => {
	const file = corePolicyData();
	editByHand(`${storeFile}.policy.json`, { ...file, rules: file.rules.map((rule) => (rule.id === "orchestrator-reply" ? { ...rule, ...more, verdict } : rule)) });
};

const threadOf = async (s: Scene) => (await orchestratorCall(s.h, { action: "read_thread", thread_id: s.threadId })).text;

describe("board_post with the answer switch on", () => {
	it.each(ACTIONS)("runs %s once on the board, as /root, with its text and notify list", async (action, argsOf) => {
		const s = await scene();
		const args = argsOf(s);
		const before = (await savedPosts(s.h)).length;
		const result = await postCall(s.h, args);
		expect(result.isError, result.text).toBe(false);
		const posts = await savedPosts(s.h);
		const added = posts.filter((post) => post.text === TEXT);
		expect(added).toEqual([expect.objectContaining({ author: "/root", channel: "findings" })]);
		expect(posts).toHaveLength(before + 1);
		if (action === "post") expect(added[0]?.threadId).not.toBe(s.threadId);
		else expect(added[0]?.threadId).toBe(s.threadId);
		if (action === "set_status") expect(await threadOf(s)).toContain("completed");
		expect(attentionItems(s.h)).toEqual([]);
		expect(heldPosts(s.h).filter((held) => held.state === "held")).toEqual([]);
	});
});

describe("board calls of the orchestrator with empty arguments", () => {
	it("posts and reads when the model fills each unused parameter with empty text", async () => {
		const s = await scene();
		const posted = await postCall(s.h, { action: "post", new_channel_name: "empty-args", text: TEXT, thread_id: "", channel_name: "" });
		expect(posted.isError, posted.text).toBe(false);
		const read = await orchestratorCall(s.h, { action: "read_thread", thread_id: s.threadId, channel_name: "", message_id: "" });
		expect(read.isError, read.text).toBe(false);
	});
});

describe("board_post with no words", () => {
	it.each(["post", "reply"])("refuses a %s of white space only, with nothing saved and nothing held", async (action) => {
		const s = await scene();
		const posts = await savedPosts(s.h);
		const where = action === "post" ? { channel_name: "findings" } : { thread_id: s.threadId };
		const result = await postCall(s.h, { action, ...where, text: " \n" });
		expect(result.isError, result.text).toBe(true);
		expect(result.text).toContain("text");
		expect(await savedPosts(s.h)).toEqual(posts);
		expect(heldPosts(s.h)).toEqual([]);
	});
});

describe("board_post and agents_to_notify", () => {
	// Board refuses a name that is not a member of the family, so this shows that the list of the call reaches Board.
	it.each(["post", "reply"])("gives Board the notify list of a %s: an unknown agent is refused and nothing is saved", async (action) => {
		const s = await scene();
		const posts = await savedPosts(s.h);
		const where = action === "post" ? { channel_name: "findings" } : { thread_id: s.threadId };
		const result = await postCall(s.h, { action, ...where, text: TEXT, agents_to_notify: ["/root/nobody"] });
		expect(result.isError, result.text).toBe(true);
		expect(result.text).toContain("/root/nobody");
		expect(await savedPosts(s.h)).toEqual(posts);
	});
});

describe("board_post with the answer switch off", () => {
	it.each(ACTIONS)("holds a %s: nothing on the board, one attention item with the full post, and the held post", async (_action, argsOf) => {
		const s = await scene();
		const args = argsOf(s);
		await s.h.policy.setAnswers(false, "engineer");
		const posts = await savedPosts(s.h);
		const thread = await threadOf(s);
		const result = await postCall(s.h, args);
		expect(result.text).toContain("orchestrator-reply");
		expect(await savedPosts(s.h)).toEqual(posts);
		expect(await threadOf(s)).toBe(thread);
		const items = attentionItems(s.h);
		expect(items).toEqual([expect.objectContaining({ verdict: "ASK", ruleId: "orchestrator-reply" })]);
		const where = (args["channel_name"] ?? args["thread_id"]) as string;
		for (const part of [TEXT, where, ...((args["agents_to_notify"] as string[] | undefined) ?? [])]) expect(items[0]?.text).toContain(part);
		if (args["status"] !== undefined) expect(items[0]?.text).toContain(args["status"]);
		expect(heldPosts(s.h)).toEqual([{ actionHash: items[0]?.actionHash, args, state: "held" }]);
		expect(s.h.notifications.sent).toEqual([expect.objectContaining({ actionHash: items[0]?.actionHash })]);
	});
});

describe("board_post that the gate or the host refuses", () => {
	it("saves nothing under a DENY rule", async () => {
		const s = await scene();
		setRule("DENY");
		const posts = await savedPosts(s.h);
		const result = await postCall(s.h, ACTIONS[0]![1](s));
		expect(result.text).toContain("orchestrator-reply");
		expect(await savedPosts(s.h)).toEqual(posts);
		expect(heldPosts(s.h)).toEqual([]);
	});

	it.each([true, false])("takes a text of 20000 characters (answers %s)", async (answers) => {
		const s = await scene();
		await s.h.policy.setAnswers(answers, "engineer");
		const full = await postCall(s.h, { action: "reply", thread_id: s.threadId, text: "a".repeat(20_000) });
		expect(full.isError, full.text).toBe(false);
		expect(heldPosts(s.h)).toHaveLength(answers ? 0 : 1);
		expect((await savedPosts(s.h)).some((post) => post.text.length === 20_000)).toBe(answers);
	});

	it("gives a DECIDE rule an attention item and calls no decider", async () => {
		const s = await scene();
		setRule("DECIDE", { decider: { url: "http://127.0.0.1:62610/decide", allow_at: 0.9 } });
		const posts = await savedPosts(s.h);
		await postCall(s.h, ACTIONS[0]![1](s));
		expect(s.h.deciderCalls).toEqual([]);
		expect(await savedPosts(s.h)).toEqual(posts);
		expect(attentionItems(s.h)).toEqual([expect.objectContaining({ verdict: "ASK", ruleId: "orchestrator-reply" })]);
		expect(heldPosts(s.h)).toEqual([expect.objectContaining({ state: "held" })]);
	});
});

describe("board_post and a vault value", () => {
	const secretPost = (s: Scene) => ({ action: "reply", thread_id: s.threadId, text: `The key is ${TOKEN} now.` });
	const redacted = `The key is [secret:${TOKEN_NAME}] now.`;

	it("saves the marker, not the value, on the board", async () => {
		const s = await scene();
		const result = await postCall(s.h, secretPost(s));
		expect(result.isError, result.text).toBe(false);
		expect((await savedPosts(s.h)).map((post) => post.text)).toContain(redacted);
		expect(JSON.stringify(await savedPosts(s.h))).not.toContain(TOKEN);
	});

	it("shows and holds the marker, not the value", async () => {
		const s = await scene();
		await s.h.policy.setAnswers(false, "engineer");
		await postCall(s.h, secretPost(s));
		expect(attentionItems(s.h)[0]?.text).toContain(redacted);
		expect(heldPosts(s.h)[0]?.args["text"]).toBe(redacted);
		expect(JSON.stringify([attentionItems(s.h), heldPosts(s.h), s.h.notifications.sent])).not.toContain(TOKEN);
	});
});

describe("a reply steer beside board_post", () => {
	it("still reaches the team lead with the answer switch on", async () => {
		const s = await scene();
		await postCall(s.h, ACTIONS[0]![1](s));
		await replyAtStop(s.h);
		expect(s.h.fake.steered.map(({ childId, text }) => ({ childId, text }))).toEqual([{ childId: CHILD_ID, text: REPLY_TEXT }]);
		expect(attentionItems(s.h)).toEqual([]);
	});

	it("still opens its own attention item with the answer switch off", async () => {
		const s = await scene();
		await s.h.policy.setAnswers(false, "engineer");
		await postCall(s.h, ACTIONS[0]![1](s));
		await replyAtStop(s.h);
		expect(s.h.fake.steered).toEqual([]);
		const items = attentionItems(s.h);
		expect(items).toHaveLength(2);
		expect(items).toContainEqual(expect.objectContaining({ childId: CHILD_ID, verdict: "ASK", ruleId: "orchestrator-reply", text: REPLY_TEXT, reason: "Rule orchestrator-reply asks you." }));
	});
});
