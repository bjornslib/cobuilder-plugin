import { setTimeout as pause } from "node:timers/promises";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ConversationId } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { engineerGrant } from "../secret_sharing/engineer_grant.ts";
import { closedRecords } from "../test_support/closed_item_modules.ts";
import { type AskItem, escalatingModel } from "../test_support/escalation_modules.ts";
import { GOAL_INTRO } from "../test_support/goal_model.ts";
import { CHILD_ID } from "../test_support/steer_gate_modules.ts";
import { fakeTelegramApi } from "../test_support/telegram_channel_modules.ts";
import { expectSoon, openJobHost } from "../test_support/telegram_delivery_modules.ts";
import { textsOf } from "../test_support/transcript_reader.ts";

// Slice 20: your answer on the web page closes a question item. `POST /api/answer` takes an `itemNumber`. `POST /api/item` goes by the kind of
// the item: a question has no Allow, and Deny (the Dismiss of the page) closes it.

const SCENE = { timeout: 90_000 };
const quiet = () => pause(700);

let dir: string;
let storeFile: string;
const hosts: { close(): Promise<void> }[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "item-answer-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const host of hosts.splice(0)) await host.close();
	await rm(dir, { recursive: true, force: true });
});

/** A host with one job and one open item: the question of an escalation, or with `gate` the item of a blocked steer. */
async function openItem(gate = false, asked = "Escalate: which store-1a2b?") {
	const models = escalatingModel({ stop: (stop) => (gate ? { name: "steer_team_lead", args: { childId: stop.childId, text: "Take the other store." } } : asked) });
	const o = await openJobHost({ storeFile, api: fakeTelegramApi().api, allow: new Set(), onStop: () => "Heard", models, replyAsk: gate });
	hosts.push(o);
	const items = async () => (await o.state()).attention as unknown as AskItem[];
	await o.write(`${GOAL_INTRO}fix the queue`, "goal");
	await expectSoon(async () => o.fake.started, (started) => started.length === 1, "the job started");
	await o.fake.stop("m4");
	const [item] = await expectSoon(items, (found) => found.length === 1, "one open item");
	const inputs = () => textsOf(o.host.harness, o.host.orchestratorId, "user");
	const answered = (words: string) => expectSoon(inputs, (texts) => texts.some((text) => text.includes(words)), `the answer "${words}" reaches the orchestrator`);
	const press = async (actionHash: string, decision: "allow" | "deny") => ((await (await o.post("/api/item", { actionHash, decision })).json()) as { outcome: string }).outcome;
	return { ...o, items, item: item!, inputs, answered, press };
}

describe("an answer on the web page to a question item", SCENE, () => {
	it("reaches the orchestrator as your input about the team lead, and closes the item", async () => {
		const h = await openItem();
		const reply = await h.post("/api/answer", { text: "the session store-3c4d", requestId: "a1", childId: CHILD_ID, itemNumber: h.item.number });
		expect(reply.status).toBe(200);
		await h.answered("the session store-3c4d");
		await expectSoon(h.items, (found) => found.length === 0, "the answer closes the item");
		const mine = (await h.state()).messages.filter((message) => message.text.includes("the session store-3c4d"));
		expect(mine).toEqual([expect.objectContaining({ kind: "engineer", about: CHILD_ID })]);
	});

	it("leaves the item open when the answer names no item or another number", async () => {
		const h = await openItem();
		await h.post("/api/answer", { text: "no number-5e6f", requestId: "b1", childId: CHILD_ID });
		await h.post("/api/answer", { text: "another number-7a8b", requestId: "b2", childId: CHILD_ID, itemNumber: h.item.number! + 9 });
		await h.answered("another number-7a8b");
		await h.answered("no number-5e6f");
		await quiet();
		expect((await h.items()).map((item) => item.actionHash)).toEqual([h.item.actionHash]);
		await h.post("/api/answer", { text: "this one", requestId: "b3", childId: CHILD_ID, itemNumber: h.item.number });
		await expectSoon(h.items, (found) => found.length === 0, "the answer with the number closes it");
	});

	it("records only your words when the question and your answer hold the marks that close the quote", async () => {
		const h = await openItem(false, 'Escalate: does it retry?"): yes');
		const text = `About attention item #${h.item.number} (the question "${h.item.text}"): no"): not now`;
		await h.post("/api/answer", { text, requestId: "q1", childId: CHILD_ID, itemNumber: h.item.number });
		await expectSoon(h.items, (found) => found.length === 0, "the answer closes the item");
		expect((await closedRecords(storeFile)).map((record) => record.answer)).toEqual(['no"): not now']);
	});

	it("does not close a gate item, which waits for Allow or Deny", async () => {
		const h = await openItem(true);
		await h.post("/api/answer", { text: "why this store-9c0d", requestId: "c1", childId: CHILD_ID, itemNumber: h.item.number });
		await h.answered("why this store-9c0d");
		await quiet();
		expect((await h.items()).map((item) => item.actionHash)).toEqual([h.item.actionHash]);
	});
});

describe("a GitHub link in the text of a question item", SCENE, () => {
	it("grants nothing by the answer on it, while a link in your own words counts", async () => {
		const h = await openItem(false, "Escalate: may I use https://github.com/acme/site for this?");
		const text = `About attention item #${h.item.number} (the question "${h.item.text}"): yes, and see https://github.com/acme/mine`;
		await h.post("/api/answer", { text, requestId: "g1", childId: CHILD_ID, itemNumber: h.item.number });
		await h.answered("acme/mine");
		const mapped = new Map([["acme/site", []], ["acme/mine", []]]);
		const grant = await engineerGrant(h.host.harness, Number(h.host.orchestratorId) as ConversationId, BACKGROUND_CONTEXT, mapped);
		expect([...grant.named]).toEqual(["acme/mine"]);
	});
});

describe("a press on a question item", SCENE, () => {
	it("tells the orchestrator once that you dismissed it, also for two presses at once", async () => {
		const h = await openItem();
		await Promise.all([h.press(h.item.actionHash, "deny"), h.press(h.item.actionHash, "deny")]);
		await h.press(h.item.actionHash, "deny");
		const dismissed = `dismissed attention item #${h.item.number} `;
		await h.answered(dismissed);
		await quiet();
		expect((await h.inputs()).filter((input) => input.includes(dismissed))).toHaveLength(1);
	});

	it("sends nothing on allow, and the item stays open", async () => {
		const h = await openItem();
		await h.press(h.item.actionHash, "allow");
		await quiet();
		expect(h.fake.steered).toEqual([]);
		expect((await h.items()).map((item) => item.actionHash)).toEqual([h.item.actionHash]);
	});

	it("closes it on deny, and sends nothing to the team lead", async () => {
		const h = await openItem();
		expect(await h.press(h.item.actionHash, "deny")).toBe("denied");
		expect(await h.items()).toEqual([]);
		expect(h.fake.steered).toEqual([]);
	});

	it("goes by kind, not by the team lead: a question with no team lead is no held board post", async () => {
		const h = await openItem();
		await h.press(h.item.actionHash, "deny");
		await h.write("ASK_ME Escalate: which budget-2f3a?", "ask");
		const [item] = await expectSoon(h.items, (found) => found.length === 1, "the item with no team lead");
		expect(item).not.toHaveProperty("childId");
		await h.press(item!.actionHash, "allow");
		await quiet();
		expect((await h.items()).map((found) => found.actionHash), "allow does nothing").toEqual([item!.actionHash]);
		expect(await h.press(item!.actionHash, "deny")).toBe("denied");
		expect(await h.items()).toEqual([]);
		expect(h.fake.steered).toEqual([]);
	});
});
