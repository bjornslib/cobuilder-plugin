import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type PressDecision, pressItem } from "../engineer_channels/engineer_press.ts";
import { closedRecords } from "../test_support/closed_item_modules.ts";
import { context } from "../test_support/transcript_reader.ts";
import { familyMember, seedThread } from "./board_scene.ts";
import { attentionItems, NOW, type PostHost, postCall, savedPosts, startPostHost } from "./post_scene.ts";

// Slice 21: each close of the item of a held board post keeps one record with one reason.

const TEXT = "Use the new parser for the queue reader.";
const settle = () => {
	const { promise, resolve } = Promise.withResolvers<void>();
	setTimeout(resolve, 300);
	return promise;
};

let dir: string;
let storeFile: string;
const open: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "closed-post-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const harness of open.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

async function boot() {
	const h = await startPostHost(storeFile);
	open.push(h.harness);
	return h;
}

/** A host with one seeded thread and the answer switch off, so each post is held. */
async function scene() {
	const h = await boot();
	const { threadId } = await seedThread(h.harness, h.orchestratorId);
	const { address } = await familyMember(h);
	await h.policy.setAnswers(false, "engineer");
	const reply = { action: "reply", thread_id: threadId, text: TEXT, agents_to_notify: [address] };
	return { h, reply };
}

async function held(h: PostHost, args: Record<string, unknown>) {
	await postCall(h, args);
	const item = attentionItems(h).find((found) => found.childId === undefined);
	expect(item, "the call held the post").toBeDefined();
	return item as NonNullable<typeof item> & { number: number };
}

const press = (h: PostHost, actionHash: string, decision: PressDecision) => pressItem(h.host as unknown as Parameters<typeof pressItem>[0], actionHash, decision);
const reasons = async () => (await closedRecords(storeFile)).sort((a, b) => a.item.number! - b.item.number!).map((record) => [record.reason, record.by]);
const added = async (h: PostHost) => (await savedPosts(h)).filter((post) => post.text === TEXT);

describe("the record of a held board post", () => {
	it.each([
		["allow", "allowed", 1],
		["deny", "denied", 0],
	] as const)("%s keeps the item as %s by the engineer at the time of the host", async (decision, reason, posts) => {
		const s = await scene();
		const item = await held(s.h, s.reply);
		await press(s.h, item.actionHash, decision);
		expect(await added(s.h)).toHaveLength(posts);
		const [record, ...more] = await closedRecords(storeFile);
		expect(more).toEqual([]);
		expect(record).toMatchObject({ reason, by: "engineer", closedAt: NOW, item: { actionHash: item.actionHash, number: item.number } });
		expect(record!.item.text).toContain(TEXT);
	});

	it("says withdrawn by the host when the board refuses the allowed post", async () => {
		const s = await scene();
		const item = await held(s.h, { action: "reply", thread_id: "no-such-thread", text: TEXT });
		expect(await press(s.h, item.actionHash, "allow")).toBe("error");
		expect(await reasons()).toEqual([["withdrawn", "host"]]);
		await press(s.h, item.actionHash, "deny");
		expect(await reasons(), "a later press changes nothing").toEqual([["withdrawn", "host"]]);
	});

	it("says allowed by the host when the gate allows the same post in a later call", async () => {
		const s = await scene();
		const item = await held(s.h, s.reply);
		await s.h.policy.setAnswers(true, "engineer");
		await postCall(s.h, { ...s.reply, text: "Another text." });
		expect(attentionItems(s.h), "another post closes nothing").toHaveLength(1);
		expect(await closedRecords(storeFile)).toEqual([]);
		await postCall(s.h, s.reply);
		expect(await added(s.h)).toHaveLength(1);
		expect(attentionItems(s.h)).toEqual([]);
		expect(await reasons()).toEqual([["allowed", "host"]]);
		expect((await closedRecords(storeFile))[0]!.item.number).toBe(item.number);
		expect(await press(s.h, item.actionHash, "deny")).toBe("unknown");
		expect(await reasons()).toEqual([["allowed", "host"]]);
	});

	it("is one record for an Allow and a Deny at once, with the reason of the press that took effect", async () => {
		const s = await scene();
		const item = await held(s.h, s.reply);
		const [allowed] = await Promise.all([press(s.h, item.actionHash, "allow"), press(s.h, item.actionHash, "deny")]);
		await settle();
		expect(await reasons()).toEqual([[allowed === "sent" ? "allowed" : "denied", "engineer"]]);
	});

	it("keeps the first record when the same post is held again, and adds one", async () => {
		const s = await scene();
		const first = await held(s.h, s.reply);
		await press(s.h, first.actionHash, "allow");
		const [before] = await closedRecords(storeFile);
		const second = await held(s.h, s.reply);
		await press(s.h, second.actionHash, "deny");
		expect(await reasons()).toEqual([
			["allowed", "engineer"],
			["denied", "engineer"],
		]);
		expect((await closedRecords(storeFile)).find((record) => record.item.number === first.number)).toEqual(before);
	});

	it("is there after a host restart, and a press then changes nothing", async () => {
		const s = await scene();
		const item = await held(s.h, s.reply);
		await press(s.h, item.actionHash, "deny");
		const before = await closedRecords(storeFile);
		await open.pop()!.close(context);
		const next = await boot();
		expect(await press(next, item.actionHash, "allow")).toBe("unknown");
		await settle();
		expect(await closedRecords(storeFile)).toEqual(before);
		expect(before).toEqual([expect.objectContaining({ reason: "denied", by: "engineer" })]);
	});
});
