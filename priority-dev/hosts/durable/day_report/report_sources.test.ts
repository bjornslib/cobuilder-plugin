import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type PressDecision, pressItem } from "../engineer_channels/engineer_press.ts";
import { LEADS, startSteerHost } from "../board_wake/steer_scene.ts";
import { post } from "../board_wake/wake_scene.ts";
import { testClock } from "../board_wake/wake_host.ts";
import { seedThread } from "../orchestrator_board/board_scene.ts";
import { attentionItems, postCall, replyAtStop, startPostHost } from "../orchestrator_board/post_scene.ts";
import { exportOf } from "../test_support/host_modules.ts";
import { context } from "../test_support/transcript_reader.ts";

// Slice 23: the sources read the host records only, and each send on the Agent board leaves a record that names who sent it.

type BoardSend = { at: number; kind: "board-steer" | "board-post"; childId?: string; text: string; by: "host" | "engineer" };
type Sources = {
	leads(): Promise<{ childId: string; task: string; newest?: unknown }[]>;
	openItems(): Promise<{ actionHash: string }[]>;
	closedItems(): Promise<{ reason: string }[]>;
	steers(): Promise<{ sentAt: number | null; childId: string }[]>;
	boardSends(): Promise<BoardSend[]>;
};
type ReportSources = (o: { host: object; storeFile: string }) => Sources;

const sourcesOf = async (host: object, storeFile: string) => (await exportOf<ReportSources>("../day_report/report_sources.ts", "reportSources"))({ host, storeFile });

const TEXT = "Use the new parser for the queue reader.";
let dir: string;
let storeFile: string;
const open: { close(context: never): Promise<void> }[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "report-sources-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const harness of open.splice(0)) await (harness as Harness).close(context);
	await rm(dir, { recursive: true, force: true });
});

async function postScene() {
	const h = await startPostHost(storeFile);
	open.push(h.harness);
	await seedThread(h.harness, h.orchestratorId);
	return h;
}

describe("reportSources", () => {
	it("reads the leads with their newest reading and the sent steers of the store", async () => {
		const h = await postScene();
		await replyAtStop(h);
		const sources = await sourcesOf(h.host, storeFile);

		const [lead] = await sources.leads();
		expect(lead).toMatchObject({ task: "Fix the reader queue", newest: expect.anything() });
		const sent = (await sources.steers()).filter((steer) => steer.sentAt !== null);
		expect(sent.map((steer) => steer.childId)).toEqual([lead?.childId]);
	});

	it("reads the open items, and the closed items after a decision", async () => {
		const h = await postScene();
		await h.policy.setAnswers(false, "engineer");
		await postCall(h, { action: "post", new_channel_name: "decisions", text: TEXT });
		const sources = await sourcesOf(h.host, storeFile);
		const [item] = attentionItems(h);
		expect((await sources.openItems()).map((found) => found.actionHash)).toEqual([item?.actionHash]);
		expect(await sources.closedItems()).toEqual([]);

		await pressItem(h.host as unknown as Parameters<typeof pressItem>[0], item!.actionHash, "deny");
		expect(await sources.openItems()).toEqual([]);
		expect((await sources.closedItems()).map((record) => record.reason)).toEqual(["denied"]);
	});
});

describe("Board send records", () => {
	it("records a board post that the orchestrator sent itself", async () => {
		const h = await postScene();
		await postCall(h, { action: "post", new_channel_name: "decisions", text: TEXT });
		const sends = await (await sourcesOf(h.host, storeFile)).boardSends();
		expect(sends).toEqual([expect.objectContaining({ kind: "board-post", by: "host", text: expect.stringContaining(TEXT) })]);
	});

	it.each([
		["allow", [expect.objectContaining({ kind: "board-post", by: "engineer", text: expect.stringContaining(TEXT) })]],
		["deny", []],
	] as const)("records a held post on %s as sent by the engineer, only when it went", async (decision: PressDecision, expected: readonly unknown[]) => {
		const h = await postScene();
		await h.policy.setAnswers(false, "engineer");
		await postCall(h, { action: "post", new_channel_name: "decisions", text: TEXT });
		const [item] = attentionItems(h);
		await pressItem(h.host as unknown as Parameters<typeof pressItem>[0], item!.actionHash, decision);
		expect(await (await sourcesOf(h.host, storeFile)).boardSends()).toEqual(expected);
	});

	it("records the steer that the host sends to a lead named in a post", async () => {
		const clock = testClock();
		const h = await startSteerHost(storeFile, clock);
		open.push(h.harness);
		const [a, b] = LEADS as [string, string];
		await post(h, a, TEXT, [h.addresses[b]!]);
		clock.advance(5000);
		for (let turn = 0; turn < 50 && h.steers.length === 0; turn++) {
			await new Promise((resolve) => setTimeout(resolve, 20));
			clock.advance(0);
		}
		expect(h.steers.map((steer) => steer.childId)).toEqual([b]);
		await new Promise((resolve) => setTimeout(resolve, 100));

		const sends = await (await sourcesOf({ harness: h.harness, redact: (text: string) => text }, storeFile)).boardSends();
		expect(sends).toEqual([expect.objectContaining({ kind: "board-steer", by: "host", childId: b })]);
	});
});
