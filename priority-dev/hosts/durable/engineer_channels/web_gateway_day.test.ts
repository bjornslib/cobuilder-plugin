import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NOW, replyAtStop, startPostHost } from "../orchestrator_board/post_scene.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { exportOf } from "../test_support/host_modules.ts";
import { fakeRoute, loadStartOversightHost } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL, scriptedModel } from "../test_support/scripted_model.ts";
import { TOKEN as VAULT_SECRET, TOKEN_NAME as VAULT_SECRET_NAME } from "../test_support/secret_sharing_modules.ts";
import { context } from "../test_support/transcript_reader.ts";
import { loadServeWebPage, type WebGateway } from "../test_support/web_channel_modules.ts";

// Slice 23: `GET /api/day/<date>` behind the page token. Today is built on demand, a past day is the stored report or 404, and no GET writes.

const TOKEN = "day-token-5f2a";
type Body = { report: { date: string; tone: string; sections: Record<string, unknown[]> }; sent: number | null };
type SaveReport = (harness: Harness, entry: { report: object; state: "sending" | "sent"; sentAt?: number }) => Promise<void>;

const dayOf = (time: number) => {
	const date = new Date(time);
	const two = (value: number) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
};
const TODAY = dayOf(NOW);
const YESTERDAY = dayOf(NOW - 86_400_000);

let dir: string;
let storeFile: string;
const harnesses: Harness[] = [];
const gateways: WebGateway[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "web-gateway-day-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const gateway of gateways.splice(0)) await gateway.close();
	for (const harness of harnesses.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

async function served() {
	const h = await startPostHost(storeFile);
	harnesses.push(h.harness);
	const gateway = await (await loadServeWebPage())({ host: h.host, storeFile, token: TOKEN, port: 0 });
	gateways.push(gateway);
	const get = (date: string, token: string | null = TOKEN) =>
		fetch(`${gateway.url}api/day/${date}`, { headers: token === null ? {} : { authorization: `Bearer ${token}` } });
	return { ...h, get };
}

/** Every row of every table of the store, after the host settled. */
async function dumpStore(): Promise<string> {
	await new Promise((resolve) => setTimeout(resolve, 300));
	const db = new DatabaseSync(storeFile, { readOnly: true });
	try {
		const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[];
		const rows = tables.map(({ name }) => [name, db.prepare(`SELECT * FROM "${name}"`).all()]);
		return JSON.stringify(rows, (_key, value) => (typeof value === "bigint" ? String(value) : value));
	} finally {
		db.close();
	}
}

describe("GET /api/day/<date>", () => {
	it("answers 401 without the page token", async () => {
		const h = await served();
		expect((await h.get(TODAY, null)).status).toBe(401);
		expect((await h.get(TODAY, "wrong")).status).toBe(401);
	});

	it("builds today on demand from the newest records, not sent yet", async () => {
		const h = await served();
		const first = await h.get(TODAY);
		expect(first.status).toBe(200);
		const before = (await first.json()) as Body;
		expect(before).toMatchObject({ sent: null, report: { date: TODAY, from: NOW - 86_400_000 } });
		expect(before.report.sections.sentWithoutYou).toEqual([]);

		await replyAtStop(h);
		const after = (await (await h.get(TODAY)).json()) as Body;
		expect(after.report.sections.sentWithoutYou?.length).toBeGreaterThan(0);
	});

	it("writes nothing to the store", async () => {
		const h = await served();
		await replyAtStop(h);
		const before = await dumpStore();
		expect((await h.get(TODAY)).status).toBe(200);
		expect((await h.get(YESTERDAY)).status).toBe(404);
		expect(await dumpStore()).toBe(before);
	});

	it("builds today fresh over a stored report of today, and writes nothing", async () => {
		const h = await served();
		const sentAt = NOW - 1_000;
		const report = { date: TODAY, from: NOW - 2 * 86_400_000, to: NOW - 2_000, sections: {}, counts: {}, unread: [], tone: "quiet" };
		const saveReport = await exportOf<SaveReport>("../day_report/report_store.ts", "saveReport");
		await saveReport(h.harness, { report, state: "sent", sentAt });
		await replyAtStop(h);
		const before = await dumpStore();
		const answer = await h.get(TODAY);
		expect(answer.status).toBe(200);
		const body = (await answer.json()) as Body;
		expect(body.sent).toBe(sentAt);
		expect(body.report.from).toBe(report.to);
		expect(body.report.sections.sentWithoutYou?.length).toBeGreaterThan(0);
		expect(await dumpStore()).toBe(before);
	});

	it("redacts a vault secret that a stored record holds", async () => {
		const h = await served();
		await h.host.startTeamLead(`Deploy with ${VAULT_SECRET}`);
		expect(await dumpStore()).toContain(VAULT_SECRET);
		const answer = await h.get(TODAY);
		expect(answer.status).toBe(200);
		const text = await answer.text();
		expect(text).toContain(`[secret:${VAULT_SECRET_NAME}]`);
		expect(text).not.toContain(VAULT_SECRET);
	});

	it("runs no command on the machine of the team leads", async () => {
		const machine = fakeProcessPort({}, {}).port;
		const commands: string[][] = [];
		let closed = false;
		const host = await (await loadStartOversightHost())({
			storeFile,
			model: SCRIPTED_MODEL,
			models: scriptedModel().models,
			route: fakeRoute().route,
			ports: {
				async run(argv, options) {
					commands.push([...argv]);
					if (closed) throw new Error("GET /api/day ran a command");
					return machine.run(argv, options);
				},
			},
			notifier: (await fakeNotifier(storeFile)).notifier,
			now: () => NOW,
		});
		harnesses.push(host.harness);
		const gateway = await (await loadServeWebPage())({ host, storeFile, token: TOKEN, port: 0 });
		gateways.push(gateway);
		await host.startTeamLead("Fix the reader queue");
		closed = true;
		const before = commands.length;
		const answer = await fetch(`${gateway.url}api/day/${TODAY}`, { headers: { authorization: `Bearer ${TOKEN}` } });
		expect(answer.status).toBe(200);
		const { report } = (await answer.json()) as { report: { unread: unknown[]; sections: Record<string, unknown[]> } };
		expect(report.unread).toEqual([]);
		expect(report.sections.stillOpen).toHaveLength(1);
		expect(commands.slice(before)).toEqual([]);
	});

	it("answers a past day with its stored report, and 404 when none is stored", async () => {
		const h = await served();
		expect((await h.get(YESTERDAY)).status).toBe(404);
		const report = { date: YESTERDAY, from: NOW - 2 * 86_400_000, to: NOW - 86_400_000, sections: {}, counts: {}, unread: [], tone: "quiet" };
		const saveReport = await exportOf<SaveReport>("../day_report/report_store.ts", "saveReport");
		await saveReport(h.harness, { report, state: "sent", sentAt: NOW - 80_000_000 });
		const stored = await h.get(YESTERDAY);
		expect(stored.status).toBe(200);
		expect(await stored.json()).toEqual({ report, sent: NOW - 80_000_000 });
	});

	it("answers 404 for a path that is not a day", async () => {
		const h = await served();
		for (const path of ["today", "2026-13-99", `${TODAY}/x`, ""]) expect((await h.get(path)).status).toBe(404);
	});
});
