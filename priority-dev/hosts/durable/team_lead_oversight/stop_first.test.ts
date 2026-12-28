import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { setTimeout as pause } from "node:timers/promises";
import { describe, expect, it, onTestFinished } from "vitest";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { keepAwake } from "../keep_awake/keep_awake.ts";
import { CHILD, lastResponseOf, type Read, SESSION, stopScene } from "../test_support/stop_first_scene.ts";
import { waitUntil } from "../test_support/transcript_reader.ts";
import { newestReadingsOf } from "../waiting_lead/waiting_state.ts";

const TIMEOUT = 60_000;
const HOUR = 3_600_000;
const stopId = (leafId: string) => `stop:${SESSION}:${leafId}`;

async function open(scene = stopScene()) {
	const run = await scene.open();
	onTestFinished(run.close);
	return { scene, run };
}
type Run = Awaited<ReturnType<typeof open>>["run"];

const holding = (texts: string[], part: string) => texts.filter((text) => text.includes(part));

/** The stop of `leafId` is in exactly one input of the orchestrator, with the last response. */
async function expectStopArrived(run: Run, leafId: string) {
	expect(await run.arrived(1), "the stop inputs of the store").toEqual([stopId(leafId)]);
	await run.idle();
	expect(holding(await run.inputs(), lastResponseOf(leafId))).toHaveLength(1);
}

const SLOW_OR_FAILED: Read[] = ["hang", "fail", "no-json"];
const NOT_READ: [Read, string][] = [
	["fail", "cannot read the session file"],
	["no-json", "no JSON"],
];

describe("a stop whose reading is slow or fails", { timeout: TIMEOUT }, () => {
	it.each(SLOW_OR_FAILED)("reaches the orchestrator once, with the last response: %s", async (read) => {
		const { run } = await open();
		run.stop("m1", read);
		await expectStopArrived(run, "m1");
		expect((await run.requests(1)).map((request) => request.newest.includes(lastResponseOf("m1")))).toEqual([true]);
	});

	it("takes the session id from the session file of Pi", async () => {
		const { run } = await open(stopScene("pi"));
		run.stop("m1", "hang");
		await expectStopArrived(run, "m1");
	});

	it("shows on the page at once, as reading", async () => {
		const { run } = await open();
		run.stop("m1", "hang");
		expect(await run.readState("reading")).toBe("reading");
		const stops = (await run.page()).messages.filter((message) => message.kind === "team-lead");
		expect(stops).toEqual([expect.objectContaining({ about: CHILD, text: lastResponseOf("m1") })]);
		expect((await run.lead()).lastStopAt).not.toBeNull();
	});

	it.each(NOT_READ)("shows as not read with the cause, and keeps the last response: %s", async (read, cause) => {
		const { run } = await open();
		run.stop("m1", read);
		await run.readState("not read");
		expect((await run.lead()).reading).toEqual({ state: "not read", cause: expect.stringContaining(cause) });
		expect((await run.page()).messages.filter((message) => message.kind === "team-lead").map((message) => message.text)).toEqual([lastResponseOf("m1")]);
	});

	it("does not hold the next stop of the lead", async () => {
		const { run } = await open();
		run.stop("m1", "hang");
		run.stop("m2", "hang");
		expect(await run.arrived(2)).toEqual([stopId("m1"), stopId("m2")]);
	});

	it("has no timer that ends the whole reading: one that takes a day is read", async () => {
		const { run } = await open();
		run.stop("m1", { mark: "after a day", takesMs: 24 * HOUR });
		expect(await run.readState("read")).toBe("read");
		expect((await run.lead()).reading).toEqual({ state: "read" });
	});
});

describe("where the reading goes", { timeout: TIMEOUT }, () => {
	it("joins the stop input when it ends before the turn of the orchestrator starts", async () => {
		const { scene, run } = await open();
		run.model.hold();
		await admitHostInput(run.host.harness, run.host.orchestratorId, "Busy work.", "busy");
		await run.requests(1);
		run.stop("m1", "hang");
		expect(await run.arrived(1), "the stop is queued while the reading runs").toEqual([stopId("m1")]);
		scene.release();
		expect(await run.readState("read")).toBe("read");
		run.model.release();
		await run.requests(2);
		await run.idle();
		await pause(300);
		expect(run.model.requests.map((request) => request.all.includes("released-m1"))).toEqual([false, true]);
		expect(run.model.requests[1]?.all).toContain(lastResponseOf("m1"));
	});

	it("starts no turn of its own after the turn, and goes with the next input about the lead", async () => {
		const { scene, run } = await open();
		run.stop("m1", "hang");
		await expectStopArrived(run, "m1");
		scene.release();
		expect(await run.readState("read")).toBe("read");
		await pause(500);
		expect(run.model.requests, "no turn for the reading").toHaveLength(1);
		run.stop("m2", "fail");
		const requests = await run.requests(2);
		expect(requests[1]?.all).toContain("released-m1");
	});

	it("is not dropped as a repeat when a later reading of the same stop succeeds", async () => {
		const { run } = await open();
		run.stop("m1", "fail");
		await expectStopArrived(run, "m1");
		run.stop("m1", { mark: "second-read-of-m1" });
		expect(await run.readState("read")).toBe("read");
		expect(run.stopIds(), "one stop gives one input").toEqual([stopId("m1")]);
		run.stop("m2", "fail");
		expect((await run.requests(2))[1]?.all).toContain("second-read-of-m1");
	});
});

describe("a reading that ends late", { timeout: TIMEOUT }, () => {
	it("of an older stop does not replace the newest one, and still reaches the orchestrator", async () => {
		const { scene, run } = await open();
		run.stop("m1", "hang");
		await expectStopArrived(run, "m1");
		run.stop("m2", { mark: "read-of-m2" });
		await run.arrived(2);
		await run.readState("read");
		await run.idle();
		scene.release();
		const inputs = await waitUntil(run.inputs, (texts) => holding(texts, "released-m1").length > 0, 5000);
		expect(holding(inputs, "released-m1")).toHaveLength(1);
		const stored = await newestReadingsOf(run.host.harness);
		expect(stored.map(({ newest }) => newest?.reading.digest?.ran)).toEqual(["read-of-m2"]);
		expect(run.host.teamLeads()[0]?.newest?.leafId).toBe("m2");
		expect((await run.lead()).reading).toEqual({ state: "read" });
		expect(run.model.requests, "one turn for each stop").toHaveLength(2);
	});

	it("during the turn of its own stop starts no turn, and is there at the next input", async () => {
		const { scene, run } = await open();
		run.model.hold();
		run.stop("m1", "hang");
		await run.requests(1);
		scene.release();
		expect(await run.readState("read")).toBe("read");
		run.model.release();
		await run.idle();
		await pause(500);
		expect(run.model.requests.map((request) => request.all.includes("released-m1"))).toEqual([false]);
		run.stop("m2", "fail");
		const next = (await run.requests(2))[1]?.all ?? "";
		expect(next.split("released-m1")).toHaveLength(2);
	});
});

describe("a host restart between the stop and the reading", { timeout: TIMEOUT }, () => {
	it("repeats nothing, and shows the stop as not read", async () => {
		const { scene, run } = await open();
		run.stop("m1", "hang");
		await expectStopArrived(run, "m1");
		await run.close();

		const next = (await open(scene)).run;
		expect((await next.lead()).reading).toEqual({ state: "not read", cause: expect.stringMatching(/\S/) });
		next.stop("m1", "hang");
		await pause(500);
		expect(next.stopIds()).toEqual([stopId("m1")]);
		expect(next.model.requests).toEqual([]);
		expect(holding(await next.inputs(), lastResponseOf("m1"))).toHaveLength(1);
		expect((await next.page()).messages.filter((message) => message.kind === "team-lead")).toHaveLength(1);
	});
});

describe("the sleep rule with a reading that never ends", { timeout: TIMEOUT }, () => {
	it("lets the machine sleep", async () => {
		const { scene, run } = await open();
		run.stop("m1", "hang");
		await expectStopArrived(run, "m1");
		const beatFile = `${scene.storeFile}.beat`;
		let check = async () => {};
		const limits = { afterWorkMs: 2 * HOUR, whileWaitingMs: 8 * HOUR };
		const keeper = await keepAwake({ host: run.host, route: run.route, beatFile, limits, now: scene.now, every: (_ms, tick) => ((check = tick), () => {}) });
		onTestFinished(() => keeper.close());
		expect(existsSync(beatFile), "the stop counts as work").toBe(true);
		await rm(beatFile);
		scene.advance(9 * HOUR);
		await check();
		expect(existsSync(beatFile)).toBe(false);
	});
});
