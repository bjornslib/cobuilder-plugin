import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startSteerHost } from "../board_wake/steer_scene.ts";
import { testClock } from "../board_wake/wake_host.ts";
import { exportOf } from "../test_support/host_modules.ts";
import { context, waitUntil } from "../test_support/transcript_reader.ts";

// Slice 24: the day report goes to Telegram once a day, also after a restart or a late start, and never counts as work.

type Delivery = { tick(): Promise<void>; close(): Promise<void> };
type Message = { chat_id: number; text: string };
type DeliveryOptions = {
	harness: Harness;
	sources: Record<string, () => Promise<unknown[]>>;
	redact(text: string): string;
	at: { hour: number; minute: number };
	chats(): Promise<number[]>;
	send(message: Message): Promise<unknown>;
	now(): number;
	every?(ms: number, run: () => Promise<void>): () => void;
	log?(line: string): void;
};
type Stored = Record<string, { report: { from: number; to: number; tone: string }; state: "sending" | "sent"; sentAt?: number }>;

const create = async (options: DeliveryOptions) =>
	(await exportOf<(o: DeliveryOptions) => Promise<Delivery>>("../day_report/report_delivery.ts", "createReportDelivery"))(options);
const storedReports = async (harness: Harness) => (await exportOf<(h: Harness) => Promise<Stored>>("../day_report/report_store.ts", "storedReports"))(harness);

const DAY = 86_400_000;
const CHAT = 4242;
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();

let dir: string;
let storeFile: string;
let now = at(26, 6, 59);
let sent: Message[] = [];
const harnesses: Harness[] = [];
const deliveries: Delivery[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "report-delivery-"));
	storeFile = join(dir, "store.sqlite");
	now = at(26, 6, 59);
	sent = [];
});

afterEach(async () => {
	for (const delivery of deliveries.splice(0)) await delivery.close();
	for (const harness of harnesses.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

const none = async () => [];
const SOURCES = {
	leads: async () => [{ childId: "team-lead-1", name: "tl-1", task: "Fix sk-secret queue", startedAt: at(26, 5) }],
	openItems: none,
	closedItems: none,
	steers: none,
	boardSends: none,
};

async function host() {
	const h = await startSteerHost(storeFile, testClock());
	harnesses.push(h.harness);
	return h;
}

async function delivery(harness: Harness, extra: Partial<DeliveryOptions> = {}) {
	const made = await create({
		harness,
		sources: SOURCES,
		redact: (text) => text.replaceAll("sk-secret", "[secret]"),
		at: { hour: 7, minute: 0 },
		chats: async () => [CHAT],
		send: async (message) => void sent.push(message),
		now: () => now,
		every: () => () => {},
		...extra,
	});
	deliveries.push(made);
	return made;
}

describe("createReportDelivery", () => {
	it("sends one report at the set time, one for each day, each starting where the last ended", async () => {
		const { harness } = await host();
		const made = await delivery(harness);
		expect(sent).toEqual([]);

		now = at(26, 7);
		await made.tick();
		await made.tick();
		expect(sent).toHaveLength(1);
		expect(sent[0]?.chat_id).toBe(CHAT);
		expect(sent[0]?.text).toContain("26 December");
		expect(sent[0]?.text).toContain("tl-1: Fix [secret] queue");
		expect(sent[0]?.text).not.toContain("sk-secret");
		expect((await storedReports(harness))["2026-12-26"]).toMatchObject({ state: "sent", sentAt: at(26, 7) });

		now = at(27, 7, 1);
		await made.tick();
		expect(sent).toHaveLength(2);
		expect((await storedReports(harness))["2026-12-27"]?.report).toMatchObject({ from: at(26, 7), to: at(27, 7, 1) });
	});

	it("sends on the first tick after a late start, with a window of 24 hours", async () => {
		const { harness } = await host();
		now = at(26, 9, 30);
		await delivery(harness);
		expect(sent).toHaveLength(1);
		expect((await storedReports(harness))["2026-12-26"]?.report.from).toBe(now - DAY);
	});

	it("sends nothing twice after a host restart", async () => {
		now = at(26, 7, 5);
		const first = await host();
		await delivery(first.harness);
		expect(sent).toHaveLength(1);
		await deliveries.pop()!.close();
		await harnesses.pop()!.close(context);

		now = at(26, 8);
		await delivery((await host()).harness);
		expect(sent).toHaveLength(1);
	});

	it("never sends again a date whose send failed, and says why in the log", async () => {
		const { harness } = await host();
		now = at(26, 7);
		const logged: string[] = [];
		const made = await delivery(harness, {
			send: async () => {
				throw new Error("sk-secret chat is gone");
			},
			log: (line) => logged.push(line),
		});
		expect((await storedReports(harness))["2026-12-26"]).toMatchObject({ state: "sending" });
		expect(logged.join("\n")).toContain("[secret] chat is gone");
		await made.tick();
		await deliveries.pop()!.close();
		await delivery(harness);
		expect(sent).toEqual([]);
	});

	it("sends a date no second time after a kill that left it in state sending", async () => {
		now = at(26, 7);
		const first = await host();
		// The send never returns, so the process dies with the report stored and not sent. The delivery is not closed, as after a kill.
		void create({
			harness: first.harness,
			sources: SOURCES,
			redact: (text) => text,
			at: { hour: 7, minute: 0 },
			chats: async () => [CHAT],
			send: () => new Promise(() => {}),
			now: () => now,
			every: () => () => {},
		});
		await waitUntil(
			() => storedReports(first.harness),
			(reports) => reports["2026-12-26"] !== undefined,
		);
		await harnesses.pop()!.close(context);

		now = at(26, 8);
		const second = await host();
		expect((await storedReports(second.harness))["2026-12-26"]).toMatchObject({ state: "sending" });
		await (await delivery(second.harness)).tick();
		expect(sent).toEqual([]);
	});

	it("waits for a chat before it stores the report", async () => {
		const { harness } = await host();
		now = at(26, 7);
		let chats: number[] = [];
		const made = await delivery(harness, { chats: async () => chats });
		expect(await storedReports(harness)).toEqual({});
		chats = [CHAT];
		await made.tick();
		expect(sent).toHaveLength(1);
	});

	it("says which sources it could not read", async () => {
		const { harness } = await host();
		now = at(26, 7);
		await delivery(harness, {
			sources: {
				...SOURCES,
				steers: async () => {
					throw new Error("disk gone");
				},
			},
		});
		expect(sent[0]?.text).toContain("not complete");
		expect(sent[0]?.text).toContain("steers: disk gone");
	});

	it("is not work: after a send, the sleep rule writes no beat", async () => {
		const h = await host();
		now = at(26, 7);
		await delivery(h.harness);
		expect(sent).toHaveLength(1);
		const keepAwake = await exportOf<(o: object) => Promise<{ close(): void }>>("../keep_awake/keep_awake.ts", "keepAwake");
		const beatFile = join(dir, "beat");
		// Long after the leads of the scene last stopped, so only the delivery could count.
		const later = at(28, 7);
		const keeper = await keepAwake({ host: h.oversight, route: {}, beatFile, limits: { afterWorkMs: 60_000, whileWaitingMs: 60_000 }, now: () => later, every: () => () => {} });
		keeper.close();
		expect(existsSync(beatFile)).toBe(false);
	});
});
