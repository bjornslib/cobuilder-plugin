import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { afterEach, beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { type AttentionItem, openAttention } from "../attention_notification/attention_item.ts";
import { openAsk } from "../attention_notification/open_ask.ts";
import { testClock } from "../board_wake/wake_host.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { pressItem } from "../engineer_channels/engineer_press.ts";
import { itemAnswer } from "../engineer_channels/telegram_item_answer.ts";
import { serveWebPage } from "../engineer_channels/web_gateway.ts";
import { createRpcTeamLeadRoute } from "../stop_delivery/rpc_team_lead_route.ts";
import { recordsOf } from "../test_support/closed_item_modules.ts";
import { fakeTeamLeadMachine } from "../test_support/fake_team_lead_machine.ts";
import { loadWaitingWorkReport } from "../test_support/host_modules.ts";
import { AGENT_SETTLED, AGENT_STARTED, NOT_WAITING } from "../test_support/keep_awake_scene.ts";
import { SESSION_TEXT } from "../test_support/pi_session_file.ts";
import { READ_OUTPUT } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL, scriptedModel } from "../test_support/scripted_model.ts";
import { sessionReadOf } from "../test_support/session_read_argv.ts";
import { textsOf } from "../test_support/transcript_reader.ts";
import { type OversightHostOptions, startOversightHost } from "./oversight_host.ts";

// openrig-borrowings slice 22: the host waits 30 seconds after a team lead ends by itself, then opens one `process-exit` item unless
// the newest Reading says done. `exitTimer` is the timer of that wait. The real route runs, over fake processes.

const TIMEOUT = 90_000;
const WAIT = 30_000;
const TOKEN = "exit-web-token-9d2a";

let dir: string;
let storeFile: string;
let clock: ReturnType<typeof testClock>;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "host-exit-"));
	storeFile = join(dir, "store.sqlite");
	clock = testClock(Date.now());
	resetOpened();
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

/** One host run on the store. A second call, after `close`, is a host restart. */
async function startRun() {
	const read: { output: object; held: Promise<void> | undefined; sessionLost?: boolean } = { output: READ_OUTPUT, held: undefined };
	const ports: ProcessPort = {
		async run(argv) {
			if (argv.includes("read")) {
				await read.held;
				return { exitCode: 0, stdout: JSON.stringify(read.output), stderr: "" };
			}
			if (sessionReadOf(argv) !== undefined) return read.sessionLost ? { exitCode: 1, stdout: "", stderr: "fake: the session file is gone" } : { exitCode: 0, stdout: SESSION_TEXT, stderr: "" };
			return { exitCode: 127, stdout: "", stderr: "fake: no such command" };
		},
	};
	const route = createRpcTeamLeadRoute({ machine: fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess), sessionDir: "/tmp/priority-dev/sessions", codingHarness: piHarness });
	const sent: AttentionItem[] = [];
	const firstProcess = opened.calls.length;
	const host = await startOversightHost({ storeFile, model: SCRIPTED_MODEL, models: scriptedModel().models, route, ports, now: clock.now, exitTimer: clock.setTimer, notifier: { send: async (item: AttentionItem) => void sent.push(item) } } as OversightHostOptions);
	let closed = false;
	const close = async () => {
		if (closed) return;
		closed = true;
		host.stopDigests();
		// A fake process ends only when told, and the route waits 10 s before it kills one.
		const stopped = route.close!();
		for (const call of opened.calls.slice(firstProcess)) call.process.exit(0);
		await stopped;
		await host.harness.close(BACKGROUND_CONTEXT);
	};
	onTestFinished(close);
	const report = await loadWaitingWorkReport();
	const items = () => report(storeFile).attention as unknown as AttentionItem[];
	const exitItems = () => items().filter((item) => item.kind === "process-exit");
	const processAt = (index: number) => opened.calls[firstProcess + index]!.process;
	const newest = () => opened.calls.at(-1)!.process;
	/** Let the host handle what happened, run the wait, and let it handle that. */
	const after = async (ms: number) => {
		await pause(200);
		clock.advance(ms);
		await pause(500);
	};
	const itemsSoon = async (count: number) => {
		for (let i = 0; i < 200 && exitItems().length !== count; i++) await pause(25);
		expect(exitItems(), `${count} process-exit item(s)`).toHaveLength(count);
		return exitItems();
	};
	/** A lead with a running process. */
	const startLead = async (task = "Fix the reader") => ({ ...(await host.startTeamLead(task)), process: newest() });
	/** The lead stops, and the host holds its Reading with `output`. */
	const stopWith = async (process: ReturnType<typeof newest>, output: object, leaf: string) => {
		const before = host.teamLeads().map((lead) => lead.newest?.readingHash);
		read.output = { ...output, leaf_id: leaf };
		process.emitStdout(AGENT_STARTED);
		process.emitStdout(AGENT_SETTLED);
		for (let i = 0; i < 200 && JSON.stringify(host.teamLeads().map((lead) => lead.newest?.readingHash)) === JSON.stringify(before); i++) await pause(25);
	};
	/** The end of the process of a lead, by itself, and the whole wait. */
	const end = async (process: ReturnType<typeof newest>) => {
		process.exit(1);
		await after(WAIT);
	};
	return { host, route, sent, read, close, items, exitItems, itemsSoon, after, startLead, stopWith, end, newest, processAt };
}

describe("a team lead that ends by itself with work open", { timeout: TIMEOUT }, () => {
	it("gives one item that names it, after 30 seconds and not before, and sends it once", async () => {
		const h = await startRun();
		const other = await h.startLead("Fix the writer");
		const lead = await h.startLead();
		lead.process.exit(1);
		await h.after(WAIT - 1_000);
		expect(h.items()).toEqual([]);
		await h.after(1_000);
		const [item] = await h.itemsSoon(1);
		expect(item).toMatchObject({ kind: "process-exit", childId: lead.childId, verdict: "ASK", number: 1, time: clock.now() });
		expect(item!.childId).not.toBe(other.childId);
		expect(item!.reason).toEqual(expect.stringMatching(/\S/));
		expect([lead.childId, h.host.leadName(lead.childId)].some((name) => item!.text?.includes(name!)), `the text names the lead: ${item!.text}`).toBe(true);
		await h.after(8 * 60 * WAIT);
		expect(h.items()).toHaveLength(1);
		expect(h.sent.map((one) => one.actionHash)).toEqual([item!.actionHash]);
	});

	it("counts the newest Reading: a lead that was done and then has a new question gives an item", async () => {
		const h = await startRun();
		const lead = await h.startLead();
		await h.stopWith(lead.process, NOT_WAITING, "m4");
		await h.stopWith(lead.process, READ_OUTPUT, "m6");
		await h.end(lead.process);
		await h.itemsSoon(1);
	});

	it("gives none for a lead whose newest Reading says done, and one for a lead beside it", async () => {
		const h = await startRun();
		const done = await h.startLead();
		const open = await h.startLead("Fix the writer");
		await h.stopWith(done.process, NOT_WAITING, "m4");
		done.process.exit(0);
		open.process.exit(0);
		await h.after(WAIT);
		const [item] = await h.itemsSoon(1);
		expect(item!.childId).toBe(open.childId);
	});

	it("reads the Reading at the end of the wait: a done stop that is read after the exit gives none", async () => {
		const h = await startRun();
		const lead = await h.startLead();
		const held = Promise.withResolvers<void>();
		h.read.output = NOT_WAITING;
		h.read.held = held.promise;
		lead.process.emitStdout(AGENT_STARTED);
		lead.process.emitStdout(AGENT_SETTLED);
		lead.process.exit(0);
		await pause(300);
		held.resolve();
		await h.after(WAIT);
		expect(h.items()).toEqual([]);
		const other = await h.startLead("Fix the writer");
		await h.end(other.process);
		await h.itemsSoon(1);
	});

	it("gives none when the host restarts the lead within the wait, and one when the new process ends", async () => {
		const h = await startRun();
		const lead = await h.startLead();
		lead.process.exit(1);
		await h.after(WAIT / 2);
		await h.host.restartIfStopped(lead.childId);
		await h.after(WAIT);
		expect(h.items()).toEqual([]);
		await h.end(h.newest());
		await h.itemsSoon(1);
	});

	it("gives none for a host stop, also inside the wait, and none at the next host start", async () => {
		const first = await startRun();
		await first.startLead("Fix the writer");
		const ended = await first.startLead();
		ended.process.exit(1);
		await first.after(WAIT / 2);
		await first.close();
		clock.advance(WAIT);
		await pause(300);
		expect(first.items()).toEqual([]);
		const second = await startRun();
		await second.after(8 * 60 * WAIT);
		expect(second.items()).toEqual([]);
		await second.host.restartIfStopped(ended.childId);
		await second.end(second.newest());
		await second.itemsSoon(1);
	});
});

describe("the item of an ended team lead", { timeout: TIMEOUT }, () => {
	async function ended() {
		const h = await startRun();
		const lead = await h.startLead();
		await h.end(lead.process);
		const [item] = await h.itemsSoon(1);
		return { ...h, lead, item: item! };
	}
	const inputs = (h: Awaited<ReturnType<typeof startRun>>) => textsOf(h.host.harness, h.host.orchestratorId, "user");
	const closingsOf = async (actionHash: string) => (await recordsOf(storeFile, actionHash)).map((record) => [record.reason, record.by]);
	const WITHDRAWN = [["withdrawn", "host"]];

	it("is withdrawn when a steer reaches the lead, whose new process did not come from a restart of the host", async () => {
		const h = await ended();
		await h.route.restart!(h.lead.childId);
		expect(h.exitItems()).toHaveLength(1);
		const answer = h.host.steering.route.steer(h.lead.childId, "go on");
		// The route takes an answer only for a line that it has written.
		for (let i = 0; i < 200 && !h.newest().written.some((line) => line.includes("go on")); i++) await pause(25);
		h.newest().emitStdout('{"type":"response","command":"prompt","success":true,"data":{"disposition":"queued"}}\n');
		expect(await answer).toBe("queued");
		await h.itemsSoon(0);
		expect(await closingsOf(h.item.actionHash)).toEqual(WITHDRAWN);
	});

	it.each([
		["a new stop", false],
		["a new stop that cannot be read", true],
	])("is withdrawn when %s arrives", async (_name, sessionLost) => {
		const h = await ended();
		await h.route.restart!(h.lead.childId);
		expect(h.exitItems()).toHaveLength(1);
		h.read.sessionLost = sessionLost;
		h.newest().emitStdout(AGENT_STARTED);
		h.newest().emitStdout(AGENT_SETTLED);
		await h.itemsSoon(0);
		expect(await closingsOf(h.item.actionHash)).toEqual(WITHDRAWN);
	});

	it("stays one item over two host restarts", async () => {
		const first = await ended();
		await first.close();
		const second = await startRun();
		await second.after(8 * 60 * WAIT);
		await second.close();
		const third = await startRun();
		await third.after(WAIT);
		expect(third.exitItems().map((item) => [item.actionHash, item.number])).toEqual([[first.item.actionHash, first.item.number]]);
		expect([...second.sent, ...third.sent]).toEqual([]);
	});

	it("closes at a restart of that lead only, and a later end gives a new item", async () => {
		const h = await ended();
		const other = await h.startLead("Fix the writer");
		await h.end(other.process);
		await h.itemsSoon(2);
		await h.host.restartIfStopped(h.lead.childId);
		const [left] = await h.itemsSoon(1);
		expect(left!.childId).toBe(other.childId);
		expect(await closingsOf(h.item.actionHash)).toEqual(WITHDRAWN);
		await h.end(h.newest());
		const again = (await h.itemsSoon(2)).find((item) => item.childId === h.lead.childId)!;
		expect(again.number).toBeGreaterThan(left!.number!);
		expect(again.actionHash).not.toBe(h.item.actionHash);
	});

	it("stays open when the restart fails", async () => {
		const h = await ended();
		opened.failWith = new Error("fake: the machine is away");
		await expect(h.host.restartIfStopped(h.lead.childId)).rejects.toThrow();
		await pause(500);
		expect(h.exitItems().map((item) => item.actionHash)).toEqual([h.item.actionHash]);
		opened.failWith = undefined;
		await h.host.restartIfStopped(h.lead.childId);
		await h.itemsSoon(0);
	});

	it("closes at your answer on the web page, which reaches the orchestrator", async () => {
		const h = await ended();
		const web = await serveWebPage({ host: h.host, storeFile, token: TOKEN, port: 0 });
		onTestFinished(() => web.close());
		const reply = await fetch(new URL("/api/answer", web.url), { method: "POST", headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" }, body: JSON.stringify({ text: "leave it store-2b4c", requestId: "x1", childId: h.lead.childId, itemNumber: h.item.number }) });
		expect(reply.status).toBe(200);
		await h.itemsSoon(0);
		expect((await inputs(h)).filter((text) => text.includes("leave it store-2b4c"))).toHaveLength(1);
	});

	it("takes a Telegram `#N words` answer", async () => {
		const h = await ended();
		expect(await itemAnswer(h.host, `#${h.item.number! + 9} leave it`)).toBeUndefined();
		const answer = await itemAnswer(h.host, `#${h.item.number} leave it store-6f8a`);
		expect(answer?.actionHash).toBe(h.item.actionHash);
		expect(answer?.content).toContain("leave it store-6f8a");
		expect(answer?.content).toContain(h.lead.childId);
	});

	it("has no Allow, and Dismiss closes every open item of that lead and no item of another", async () => {
		const h = await ended();
		const other = await h.startLead("Fix the writer");
		const deps = { harness: h.host.harness, state: () => ({ teamLeads: [], newestReadings: {} }), now: clock.now, notifier: { send: async () => {} } };
		await openAsk({ kind: "question", childId: h.lead.childId, source: "entry:901", text: "Escalate: which store?", reason: "r" }, deps);
		await openAttention({ verdict: "ASK", ruleId: "no-match", actionHash: "gate-of-lead", readingHash: "" }, h.lead.childId, { ...deps, steer: { text: "push", now: clock.now } });
		await openAsk({ kind: "question", childId: other.childId, source: "entry:902", text: "Escalate: which key?", reason: "r" }, deps);
		expect(h.items()).toHaveLength(4);
		const ofLead = h.items().filter((item) => item.childId === h.lead.childId);
		expect(await pressItem(h.host, h.item.actionHash, "allow")).toBe("unknown");
		expect(h.items()).toHaveLength(4);
		expect(await pressItem(h.host, h.item.actionHash, "deny")).toBe("denied");
		expect(h.items().map((item) => item.childId)).toEqual([other.childId]);
		expect(await Promise.all(ofLead.map((item) => closingsOf(item.actionHash)))).toEqual(Array(3).fill([["team lead ended", "engineer"]]));
		await pause(300);
		expect((await inputs(h)).filter((text) => text.includes(`#${h.item.number}`))).toHaveLength(1);
	});
});
