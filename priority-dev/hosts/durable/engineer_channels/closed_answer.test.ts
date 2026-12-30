import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NOW, startPostHost } from "../orchestrator_board/post_scene.ts";
import { closedRecords } from "../test_support/closed_item_modules.ts";
import { type AskItem, escalatingModel, loadOpenAsk } from "../test_support/escalation_modules.ts";
import { GOAL_INTRO } from "../test_support/goal_model.ts";
import { TOKEN } from "../test_support/secret_sharing_modules.ts";
import { CHILD_ID } from "../test_support/steer_gate_modules.ts";
import { fakeTelegramApi, textUpdate } from "../test_support/telegram_channel_modules.ts";
import { expectSoon, loadServeTelegramJobs, openJobHost } from "../test_support/telegram_delivery_modules.ts";
import { context, textsOf } from "../test_support/transcript_reader.ts";
import { loadServeWebPage } from "../test_support/web_channel_modules.ts";

// Slice 21: your answer to a question item is kept on its record, with the values of the vault redacted.

const SCENE = { timeout: 90_000 };
const ENGINEER = 4242;
const WEB_TOKEN = "closed-answer-web-token";
// A real wait: a test that shows that a record did not change has no event to wait for.
const quiet = () => pause(700);

let dir: string;
let storeFile: string;
const closers: (() => Promise<unknown>)[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "closed-answer-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const close of closers.splice(0).reverse()) await close();
	await rm(dir, { recursive: true, force: true });
});

async function openQuestionItem() {
	const telegram = fakeTelegramApi();
	const models = escalatingModel({ stop: () => "Escalate: which store-1a2b?" });
	const o = await openJobHost({ storeFile, api: telegram.api, allow: new Set([ENGINEER]), onStop: () => "Heard", models });
	closers.push(() => o.close());
	const items = async () => (await o.state()).attention as unknown as AskItem[];
	await o.write(`${GOAL_INTRO}fix the queue`, "goal");
	await expectSoon(async () => o.fake.started, (started) => started.length === 1, "the job started");
	await o.fake.stop("m4");
	const [item] = await expectSoon(items, (found) => found.length === 1, "one open item");
	const inputs = () => textsOf(o.host.harness, o.host.orchestratorId, "user");
	const heard = (words: string) => expectSoon(inputs, (texts) => texts.some((text) => text.includes(words)), `"${words}" reaches the orchestrator`);
	const answer = async (text: string, requestId: string, itemNumber?: number) => {
		expect((await o.post("/api/answer", { text, requestId, childId: CHILD_ID, ...(itemNumber === undefined ? {} : { itemNumber }) })).status).toBe(200);
		await heard(text);
	};
	const closed = () => expectSoon(items, (found) => found.length === 0, "the item closed");
	let update = 9000;
	const write = (text: string, more: object = {}) => {
		const u = textUpdate(update++, ENGINEER, text);
		telegram.push({ ...u, message: { ...u.message!, ...more } });
	};
	return { ...o, items, item: item!, answer, heard, closed, write };
}

describe("the record of an answered question item", SCENE, () => {
	it("says answered by the engineer, with your words", async () => {
		const h = await openQuestionItem();
		const before = Date.now();
		await h.answer("the session store-3c4d", "a1", h.item.number);
		await h.closed();
		const [record, ...more] = await closedRecords(storeFile);
		expect(more).toEqual([]);
		expect(record).toMatchObject({ reason: "answered", by: "engineer", item: { actionHash: h.item.actionHash, kind: "question", childId: CHILD_ID, number: h.item.number, text: "Escalate: which store-1a2b?" } });
		expect(record!.answer).toContain("the session store-3c4d");
		expect(record!.closedAt).toBeGreaterThanOrEqual(before);
		expect(record!.closedAt).toBeLessThanOrEqual(Date.now());
	});

	it("is not written for an answer with no item number or another one", async () => {
		const h = await openQuestionItem();
		await h.answer("no number-5e6f", "b1");
		await h.answer("another number-7a8b", "b2", h.item.number! + 9);
		await quiet();
		expect(await closedRecords(storeFile)).toEqual([]);
		expect(await h.items()).toHaveLength(1);
	});

	it("keeps the first answer and reason at a second answer and a Dismiss", async () => {
		const h = await openQuestionItem();
		await h.answer("first words-1111", "c1", h.item.number);
		await h.closed();
		const first = await closedRecords(storeFile);
		await h.answer("second words-2222", "c2", h.item.number);
		await h.post("/api/item", { actionHash: h.item.actionHash, decision: "deny" });
		await quiet();
		expect(await closedRecords(storeFile)).toEqual(first);
		expect(first[0]!.answer).not.toContain("second words-2222");
	});

	it("says denied for Dismiss, also after a host restart", async () => {
		const h = await openQuestionItem();
		await h.post("/api/item", { actionHash: h.item.actionHash, decision: "deny" });
		await h.closed();
		await h.close();
		const next = await openJobHost({ storeFile, api: fakeTelegramApi().api, allow: new Set(), onStop: () => "Heard", models: escalatingModel() });
		closers.push(() => next.close());
		expect((await closedRecords(storeFile)).map((record) => [record.reason, record.by, record.item.number])).toEqual([["denied", "engineer", h.item.number]]);
	});

	it("says answered for #N on Telegram, with your words, and a forwarded one records nothing", async () => {
		const h = await openQuestionItem();
		h.write(`#${h.item.number} forwarded words-3333`, { forward_origin: { type: "user" } });
		await h.heard("forwarded words-3333");
		expect(await closedRecords(storeFile)).toEqual([]);
		h.write(`#${h.item.number} the telegram store-4444`);
		await h.closed();
		const records = await closedRecords(storeFile);
		expect(records.map((record) => [record.reason, record.by])).toEqual([["answered", "engineer"]]);
		expect(records[0]!.answer).toContain("the telegram store-4444");
	});
});

/** A host with a vault of one secret, one open question item, and the web page. */
async function openWithVault() {
	const h = await startPostHost(storeFile);
	closers.push(() => h.harness.close(context));
	const state = () => ({ teamLeads: [], newestReadings: {} });
	const item = await (await loadOpenAsk())(
		{ kind: "question", source: "test:1", text: "Escalate: which key?", reason: "The orchestrator asks you." },
		{ harness: h.harness, state, now: () => NOW, notifier: h.notifications.notifier },
	);
	const host = h.host as unknown as Parameters<Awaited<ReturnType<typeof loadServeWebPage>>>[0]["host"];
	const web = await (await loadServeWebPage())({ host, storeFile, token: WEB_TOKEN, port: 0 });
	closers.push(() => web.close());
	const call = (path: string, init: RequestInit = {}) => fetch(new URL(path, web.url), { ...init, headers: { authorization: `Bearer ${WEB_TOKEN}`, "content-type": "application/json" } });
	return { ...h, host, item: item!, call };
}

describe("a secret value in an answer", SCENE, () => {
	async function expectRedacted(h: Awaited<ReturnType<typeof openWithVault>>) {
		const records = await expectSoon(() => closedRecords(storeFile), (found) => found.length === 1, "one record");
		expect(records[0]!.answer).toContain("use the key");
		expect(records[0]!.answer).toContain("and go on");
		expect(records[0]!.answer).toContain("[secret");
		expect(JSON.stringify(records)).not.toContain(TOKEN);
		const listed = await h.call("/api/items/closed");
		expect(listed.status).toBe(200);
		const body = await listed.text();
		expect(body).toContain("use the key");
		expect(body).not.toContain(TOKEN);
	}

	it("is redacted on the record of an answer on the page", async () => {
		const h = await openWithVault();
		const sent = await h.call("/api/answer", { method: "POST", body: JSON.stringify({ text: `use the key ${TOKEN} and go on`, requestId: "s1", itemNumber: h.item.number }) });
		expect(sent.status).toBe(200);
		await expectRedacted(h);
	});

	it("is redacted on the record of an answer on Telegram", async () => {
		const h = await openWithVault();
		const telegram = fakeTelegramApi();
		const gateway = await (await loadServeTelegramJobs())({ host: h.host, api: telegram.api, allow: new Set([ENGINEER]), log: () => {}, storeFile });
		closers.push(() => gateway.close());
		telegram.push(textUpdate(1, ENGINEER, `#${h.item.number} use the key ${TOKEN} and go on`));
		await expectRedacted(h);
	});
});
