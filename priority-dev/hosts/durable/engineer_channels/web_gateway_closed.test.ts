import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NOW, startPostHost } from "../orchestrator_board/post_scene.ts";
import { type ClosedItem, loadCloseItem } from "../test_support/closed_item_modules.ts";
import { loadOpenAsk } from "../test_support/escalation_modules.ts";
import { TOKEN } from "../test_support/secret_sharing_modules.ts";
import { context } from "../test_support/transcript_reader.ts";
import { loadServeWebPage } from "../test_support/web_channel_modules.ts";

// Slice 21: `GET /api/items/closed` gives the closed records, newest first, to a page with the token only.

const WEB_TOKEN = "closed-list-web-token";

let dir: string;
let storeFile: string;
const closers: (() => Promise<unknown>)[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "web-closed-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const close of closers.splice(0).reverse()) await close();
	await rm(dir, { recursive: true, force: true });
});

async function scene() {
	const h = await startPostHost(storeFile);
	closers.push(() => h.harness.close(context));
	const host = h.host as unknown as Parameters<Awaited<ReturnType<typeof loadServeWebPage>>>[0]["host"];
	const web = await (await loadServeWebPage())({ host, storeFile, token: WEB_TOKEN, port: 0 });
	closers.push(() => web.close());
	const get = async (authorization: string | null = `Bearer ${WEB_TOKEN}`) => {
		const response = await fetch(new URL("/api/items/closed", web.url), { headers: authorization === null ? {} : { authorization } });
		return { status: response.status, body: await response.text() };
	};
	const state = () => ({ teamLeads: [], newestReadings: {} });
	let sources = 0;
	/** One question item, closed at `closedAt` with `answer`. */
	async function closed(text: string, closedAt: number, answer: string) {
		const item = await (await loadOpenAsk())(
			{ kind: "question", source: `test:${++sources}`, text, reason: "The orchestrator asks you." },
			{ harness: h.harness, state, now: () => NOW, notifier: h.notifications.notifier },
		);
		return { item: item!, close: async () => (await loadCloseItem())(h.harness, item!.actionHash, { reason: "answered", by: "engineer", closedAt, answer }) };
	}
	return { get, closed };
}

describe("GET /api/items/closed", () => {
	it("gives an empty list with no closed item, also with an open one", async () => {
		const s = await scene();
		await s.closed("Escalate: still open?", NOW, "");
		const reply = await s.get();
		expect(reply.status).toBe(200);
		expect(JSON.parse(reply.body)).toEqual([]);
	});

	it("gives each record with its item, reason, time, and answer, newest first by the time it closed", async () => {
		const s = await scene();
		const first = await s.closed("Escalate: first?", NOW + 3_000, "a-3");
		const second = await s.closed("Escalate: second?", NOW + 1_000, "a-1");
		const third = await s.closed("Escalate: third?", NOW + 2_000, "a-2");
		await third.close();
		await first.close();
		await second.close();
		const records = JSON.parse((await s.get()).body) as ClosedItem[];
		expect(records.map((record) => [record.item.text, record.answer])).toEqual([
			["Escalate: first?", "a-3"],
			["Escalate: third?", "a-2"],
			["Escalate: second?", "a-1"],
		]);
		expect(records[0]).toMatchObject({ reason: "answered", by: "engineer", closedAt: NOW + 3_000, item: { number: first.item.number, actionHash: first.item.actionHash } });
	});

	it.each([
		["no token", null],
		["another token", "Bearer not-the-page-token"],
	])("refuses a call with %s and shows no record", async (_name, authorization) => {
		const s = await scene();
		await (await s.closed("Escalate: private-7c2e?", NOW, "answer-7c2e")).close();
		const refused = await s.get(authorization);
		expect(refused.status).toBe(401);
		expect(refused.body).not.toContain("7c2e");
		expect((await s.get()).body).toContain("answer-7c2e");
	});

	it("redacts a vault value in the item text and in the answer", async () => {
		const s = await scene();
		await (await s.closed(`Escalate: may I use ${TOKEN}?`, NOW, `yes, ${TOKEN}`)).close();
		const reply = await s.get();
		expect(reply.body).toContain("may I use [secret");
		expect(reply.body).toContain("yes, [secret");
		expect(reply.body).not.toContain(TOKEN);
	});
});
