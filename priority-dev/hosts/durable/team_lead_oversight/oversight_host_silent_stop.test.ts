import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ConversationId } from "@earendil-works/pi-durable";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { readSavedThreads } from "@howaboua/pi-durable-board";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { closeItem, listClosedItems } from "../attention_notification/closed_item.ts";
import { openAsk } from "../attention_notification/open_ask.ts";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import type { BoardArgs, TeamLeadBoard } from "../team_lead_board/team_lead_board_contract.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { loadWaitingWorkReport } from "../test_support/host_modules.ts";
import { fakeRoute, STEERABLE_READ_OUTPUT } from "../test_support/oversight_modules.ts";
import { fakeProcessPort, READ_OUTPUT } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { CHILD_ID, messageLine, sessionTextAt, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import { steeringModel } from "../test_support/steering_model.ts";
import { context, waitUntil } from "../test_support/transcript_reader.ts";
import { startOversightHost } from "./oversight_host.ts";

// Openrig slice 29: a team lead that sits idle for 30 minutes gives one question item. The tests run the host offline, on a fake route and a clock
// that they move, and they call the scan of the host themselves.

const START = 1_700_000_000_000;
const MINUTE = 60_000;
const OTHER_ID = "team-lead-9";
const TIMEOUT = 30_000;

let dir: string;
let storeFile: string;
let clock: number;
const closers: (() => Promise<void>)[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "silent-stop-"));
	storeFile = join(dir, "store.sqlite");
	clock = START;
});

afterEach(async () => {
	for (const close of closers.splice(0)) await close();
	await rm(dir, { recursive: true, force: true });
});

type Report = { childId?: string; kind?: string; label?: string; text?: string; actionHash: string; number?: number };

/** One run of the host on the store. `lead` is what the route says of the team leads now. */
async function openHost(readOutput: object = READ_OUTPUT) {
	const files: Record<string, string> = { [TEAM_LEAD_FILE]: sessionTextAt() };
	const output = structuredClone(readOutput) as Record<string, unknown>;
	const fake = fakeRoute();
	const lead = { running: true, turnRunning: false };
	let board: TeamLeadBoard | undefined;
	const ids = [CHILD_ID, OTHER_ID];
	Object.assign(fake.route, {
		start: async () => ({ childId: ids.shift()!, sessionFile: TEAM_LEAD_FILE }),
		running: () => lead.running,
		turnRunning: () => lead.turnRunning,
		runCheck: () => new Promise(() => {}),
		onBoard: (next: TeamLeadBoard) => void (board = next),
	});
	const notifications = await fakeNotifier(storeFile);
	let scan: (() => Promise<void>) | undefined;
	const host = await startOversightHost({
		storeFile,
		model: SCRIPTED_MODEL,
		models: steeringModel(() => undefined).models,
		route: fake.route as TeamLeadRoute,
		ports: fakeProcessPort(files, output).port,
		notifier: notifications.notifier,
		now: () => clock,
		silentEvery: (_ms, run) => {
			scan = run;
			return () => {};
		},
	});
	let closed = false;
	const close = async () => {
		if (!closed) await host.harness.close(context);
		closed = true;
	};
	closers.push(close);
	const report = await loadWaitingWorkReport();

	/** A stop of the first team lead, and the end of its reading. */
	const stop = async (leafId = "m4") => {
		if (leafId !== "m4") files[TEAM_LEAD_FILE] = sessionTextAt([messageLine(leafId, "m4", "assistant", [{ type: "text", text: "The work goes on." }])]);
		output.leaf_id = leafId;
		await fake.stop(leafId);
		await waitUntil(
			async () => host.teamLeads()[0],
			(first) => first?.newest?.reading !== undefined && first.reading?.state !== "reading",
		);
	};
	/** `minutes` pass, and the host looks. The answer is the open items. */
	const after = async (minutes: number): Promise<Report[]> => {
		clock += minutes * MINUTE;
		if (scan === undefined) throw new Error("the host set no scan for silent stops");
		await scan();
		return report(storeFile).attention as Report[];
	};
	const call = (childId: string, args: BoardArgs) => board!.callBoard(childId, randomUUID(), args);
	const threads = async () => {
		const storage = await openNodeSqliteStorage(storeFile);
		const all = await readSavedThreads(storage, Number(host.orchestratorId) as ConversationId, context);
		await storage.close(context);
		return all;
	};
	return { host, fake, lead, output, files, notifications, stop, after, call, threads, close };
}

/** A host with one team lead that stopped with work open. */
async function stopped(readOutput?: object) {
	const o = await openHost(readOutput);
	await o.host.startTeamLead("Fix the reader queue");
	await o.stop();
	return o;
}

const silentItems = (items: Report[]) => items.filter((item) => item.label === "Silent stop");

describe("a silent stop", () => {
	it("opens one question item when the lead is idle for 30 minutes, and sends it once", { timeout: TIMEOUT }, async () => {
		const o = await stopped();
		expect(await o.after(29)).toEqual([]);
		const items = await o.after(1);
		expect(items).toHaveLength(1);
		expect(items[0]).toMatchObject({ kind: "question", label: "Silent stop", childId: CHILD_ID });
		expect(items[0]!.text).toContain(o.host.leadName(CHILD_ID));
		expect(await o.after(45)).toHaveLength(1);
		expect(o.notifications.sent).toHaveLength(1);
	});

	it("opens no second item for the same stop after the first one closed", { timeout: TIMEOUT }, async () => {
		const o = await stopped();
		const [item] = await o.after(30);
		await closeItem(o.host.harness, item!.actionHash, { reason: "answered", by: "engineer", closedAt: clock, answer: "Wait." });
		expect(await o.after(60)).toEqual([]);
	});

	it("gives none for a job that is done", { timeout: TIMEOUT }, async () => {
		const o = await stopped(STEERABLE_READ_OUTPUT);
		expect(await o.after(60)).toEqual([]);
	});

	it("gives none for a lead whose process ended", { timeout: TIMEOUT }, async () => {
		const o = await stopped();
		o.lead.running = false;
		expect(await o.after(60)).toEqual([]);
	});

	it("gives none while a turn of the lead runs", { timeout: TIMEOUT }, async () => {
		const o = await stopped();
		o.lead.turnRunning = true;
		expect(await o.after(60)).toEqual([]);
	});

	it("gives none while the check of the job runs", { timeout: TIMEOUT }, async () => {
		const o = await openHost();
		await o.host.startAllowed("Fix the reader queue", [], { check: "npm test" });
		await o.stop();
		o.output.status = "done";
		o.output.needs_human = false;
		o.output.leaf_id = "m5";
		o.files[TEAM_LEAD_FILE] = sessionTextAt([messageLine("m5", "m4", "assistant", [{ type: "text", text: "All tests pass." }])]);
		void o.fake.stop("m5");
		await waitUntil(
			async () => o.host.teamLeads()[0]?.check,
			(check) => check !== undefined && JSON.stringify(check).includes("running"),
		);
		expect(await o.after(60)).toEqual([]);
	});

	it("gives no second item to a lead with an open item", { timeout: TIMEOUT }, async () => {
		const o = await stopped();
		await openAsk(
			{ kind: "question", childId: CHILD_ID, source: "test", text: "Which parser?", reason: "The orchestrator asks you." },
			{ harness: o.host.harness, state: () => ({ teamLeads: [CHILD_ID], newestReadings: {} }), now: () => clock, notifier: o.notifications.notifier },
		);
		const items = await o.after(60);
		expect(items).toHaveLength(1);
		expect(silentItems(items)).toEqual([]);
	});

	it("is closed as overtaken by a new stop, and the new stop gives its own item", { timeout: TIMEOUT }, async () => {
		const o = await stopped();
		expect(await o.after(30)).toHaveLength(1);
		await o.stop("m5");
		expect(await o.after(29)).toEqual([]);
		expect(listClosedItems(storeFile)).toMatchObject([{ reason: "overtaken", by: "host", item: { label: "Silent stop" } }]);
		expect(silentItems(await o.after(1))).toHaveLength(1);
	});

	it("gives none after a restart until the lead runs again", { timeout: TIMEOUT }, async () => {
		const first = await stopped();
		await first.close();
		const second = await openHost();
		expect(await second.after(60)).toEqual([]);
		await second.stop("m5");
		expect(silentItems(await second.after(30))).toHaveLength(1);
	});
});

describe("the blocker thread of a silent stop", () => {
	it("is the newest one that the lead raised and that no one else answered", { timeout: TIMEOUT }, async () => {
		const o = await openHost();
		await o.host.startTeamLead("Fix the reader queue");
		await o.host.startTeamLead("Write the parser");
		const raise = async (problem: string) => {
			clock += MINUTE;
			await o.call(CHILD_ID, { action: "raise_blocker", problem, tried: "a retry", need: "a decision" });
			const thread = (await o.threads()).find((one) => one.posts[0]!.text.includes(problem));
			return thread!.threadId;
		};
		const older = await raise("the lock is held");
		const newer = await raise("the parser drops rows");
		await o.call(OTHER_ID, { action: "reply", thread_id: newer, text: "Read the header row first." });
		await o.call(CHILD_ID, { action: "reply", thread_id: older, text: "Still held." });
		await o.stop();
		const [item] = silentItems(await o.after(30));
		expect(item!.text).toContain(older);
		expect(item!.text).not.toContain(newer);
	});
});
