// openrig-borrowings slice 14: after a restart, missed work and lost steers are found.
import { spawn } from "node:child_process";
import { copyFileSync, mkdtempSync, readdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { piSession } from "../coding_harness/pi/pi_session.ts";
import { steerTeamLead } from "../steer_delivery/steer_team_lead_tool.ts";
import { authorizationRecordsOf } from "../test_support/authorization_records.ts";
import { HAS_GNU_DD } from "../test_support/real_machine.ts";
import { scriptedHarness, scriptedSession } from "../test_support/scripted_harness.ts";
import { sessionWith, SECRET } from "../test_support/linked_session.ts";
import { steerIdOf, steerTextOf } from "../test_support/steer_message.ts";
import { delivered, type MissedOptions, say, sessionOf, startMissedHost, STEER_TEXT, storeOf } from "./missed_scene.ts";

const TIMEOUT = 90_000;

type Scene = Awaited<ReturnType<typeof startMissedHost>>;

function folder(): string {
	const dir = mkdtempSync(join(tmpdir(), "missed-work-"));
	onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
	return dir;
}

/** A host that the test closes itself, or else at its end. */
async function open(dir: string, options: MissedOptions = {}): Promise<Scene> {
	const scene = await startMissedHost(dir, options);
	let closed = false;
	const close = async () => {
		if (closed) return;
		closed = true;
		await scene.close();
	};
	onTestFinished(close);
	return { ...scene, close };
}

const count = (texts: string[], part: string) => texts.join("\u0000").split(part).length - 1;
/** The inputs that name the lead. */
const naming = (texts: string[], childId: string) => texts.filter((text) => new RegExp(`${childId}(?!\\d)`).test(text));
/** The inputs of the host that hold the steer text: the orchestrator's own "STEER" input of the test is not one. */
const reports = (texts: string[]) => texts.filter((text) => text.includes(STEER_TEXT) && !text.startsWith("STEER "));
const recordsOf = (dir: string) => authorizationRecordsOf(storeOf(dir)) as unknown as { actionHash: string; childId: string; sentAt: number | null; lostAt?: number; text?: string }[];
const pause = () => new Promise((resolve) => setTimeout(resolve, 25));

describe.each([
	{ name: "pi", session: piSession },
	{ name: "scripted", session: scriptedHarness.session },
] as const)("resumeStateOf ($name)", ({ name, session }) => {
	const text = (entries: [string, string, string?][]) =>
		name === "scripted"
			? scriptedSession("/w", entries.map(([id, role, said]) => ({ id, role, text: said ?? id })), "s")
			: `${[{ type: "session", id: "s" }, ...entries.map(([id, role, said]) => ({ type: "message", id, message: { role, content: said ?? id, ...(role === "assistant" ? { stopReason: "stop" } : {}) } }))].map((line) => JSON.stringify(line)).join("\n")}\n`;
	const state = (entries: [string, string][], saved?: string) => {
		const members = session as unknown as { resumeStateOf?(text: string, saved: string | undefined): { state: string; messageId?: string } };
		expect(typeof members.resumeStateOf).toBe("function");
		return members.resumeStateOf!(text(entries), saved);
	};

	it("tells the same leaf, a settled answer after it, and a cut-off run apart", () => {
		expect(state([["a", "user"], ["b", "assistant"]], "b").state).toBe("same");
		expect(state([["a", "user"], ["b", "assistant"], ["c", "user"], ["d", "assistant"]], "b").state).toBe("settled");
		expect(state([["a", "user"], ["b", "assistant"], ["c", "user"]], "b")).toMatchObject({ state: "cut off", messageId: "c" });
		expect(state([["a", "user"]], undefined)).toMatchObject({ state: "cut off", messageId: "a" });
		expect(state([["a", "user"], ["b", "assistant"]], undefined).state).toBe("settled");
	});
});

describe("resumeStateOf on a Pi file", () => {
	const line = (value: object) => JSON.stringify(value);
	const message = (id: string, role: string, stopReason?: string) => line({ type: "message", id, message: { role, content: [{ type: "text", text: id }], stopReason } });
	const read = (lines: string[], saved: string) => {
		const members = piSession as unknown as { resumeStateOf?(text: string, saved: string): { state: string; messageId?: string } };
		expect(typeof members.resumeStateOf).toBe("function");
		return members.resumeStateOf!([line({ type: "session", id: "s" }), ...lines].join("\n"), saved);
	};
	const before = [message("a", "user"), message("b", "assistant", "stop")];

	it.each([
		["a tool call with no result", [message("c", "user"), message("d", "assistant", "toolUse")], "d"],
		["a tool result with no answer", [message("c", "assistant", "toolUse"), message("d", "toolResult")], "d"],
		["an aborted answer of a closed input", [message("c", "user"), message("d", "assistant", "aborted")], "d"],
		["a torn last line", [message("c", "user"), '{"type":"message","id":"d","mess'], "c"],
	])("%s is cut off", (_name, after, messageId) => {
		expect(read([...before, ...after], "b")).toMatchObject({ state: "cut off", messageId });
	});

	it("takes an entry that is no message after the saved leaf as nothing new", () => {
		expect(read([...before, line({ type: "model_change", id: "z", provider: "p", modelId: "m" })], "b").state).toBe("same");
	});
});

describe.skipIf(!HAS_GNU_DD)("missed work after a host restart", { timeout: TIMEOUT }, () => {
	it("admits a stop that the host never read, once, and not the stop that it did read", async () => {
		const dir = folder();
		const first = await open(dir);
		const worker = await first.lead();
		const done = await first.lead();
		say(dir, worker, "assistant", "MARK-EARLIER Half of the queue is done.");
		await first.stop(worker);
		say(dir, done, "assistant", "MARK-READ The other job is done.");
		await first.stop(done);
		await first.settled();
		say(dir, worker, "user", "Go on");
		say(dir, worker, "assistant", "MARK-UNHEARD The queue is done.");
		await first.close();

		for (const host of [1, 2]) {
			const next = await open(dir);
			const texts = await next.settled();
			expect(count(texts, "MARK-UNHEARD"), `restart ${host}`).toBe(1);
			expect(count(texts, "MARK-EARLIER"), `restart ${host}`).toBe(1);
			expect(count(texts, "MARK-READ"), `restart ${host}`).toBe(1);
			expect(await next.admitted(`stop:sess-${worker}:e4`), "the request id of a stop, so a late route stop adds nothing").toBe(true);
			await next.stop(worker);
			expect(count(await next.settled(), "MARK-UNHEARD"), "the route tells of the same stop").toBe(1);
			await next.close();
		}
	});

	it("gives one message for each run that was cut off, and nothing for an ended or never-started lead", async () => {
		const dir = folder();
		const first = await open(dir);
		const firstRun = await first.lead();
		const toolRun = await first.lead();
		const aborted = await first.lead();
		const ended = await first.lead();
		const noFile = await first.lead("none");
		const headerOnly = await first.lead("header");
		say(dir, toolRun, "assistant", "MARK-TOOL-STOP Ready.");
		await first.stop(toolRun);
		say(dir, ended, "assistant", "MARK-ENDED All done.");
		await first.stop(ended);
		await first.settled();
		say(dir, toolRun, "user", "Run the tests");
		const toolLeaf = say(dir, toolRun, "assistant", "Running them.", "toolUse");
		const abortedLeaf = say(dir, aborted, "assistant", "I was writ", "aborted");
		await first.close();
		const earlier = [firstRun, toolRun, aborted, ended, noFile, headerOnly];
		const restores = [[firstRun, "e1"], [toolRun, toolLeaf], [aborted, abortedLeaf]] as const;

		let base: number[] | undefined;
		for (const host of [1, 2]) {
			const next = await open(dir);
			const texts = await next.settled();
			for (const [childId, messageId] of restores) expect(await next.admitted(`restore:${childId}:${messageId}`), `restart ${host}: ${childId}`).toBe(true);
			expect(naming(texts, firstRun), `restart ${host}`).toHaveLength(1);
			expect(naming(texts, aborted), `restart ${host}`).toHaveLength(1);
			// Its earlier stop and its cut-off run.
			expect(naming(texts, toolRun).filter((text) => !text.includes("MARK-TOOL-STOP") && !text.includes("earlier stop")), `restart ${host}`).toHaveLength(1);
			expect(naming(texts, noFile), "a lead with no session file").toEqual([]);
			expect(naming(texts, headerOnly), "a lead with no message").toEqual([]);
			expect(count(texts, "MARK-ENDED"), "a read stop").toBe(1);
			const sizes = earlier.map((childId) => naming(texts, childId).length);
			if (base !== undefined) expect(sizes, "the second restart adds nothing").toEqual(base);
			base = sizes;
			await next.close();
		}
	});
});

/** A dir where a lead stopped, then got a steer that Pi never wrote, and the host ended. */
async function lostSteer(dir: string) {
	const first = await open(dir);
	const childId = await first.lead();
	say(dir, childId, "assistant", "MARK-BEFORE Waiting.");
	await first.stop(childId);
	await first.settled();
	await pause();
	first.behaviour.dropSteers = true;
	await first.steer(childId);
	expect(delivered(dir)).toHaveLength(1);
	await first.close();
	const [record] = recordsOf(dir);
	return { childId, actionHash: record!.actionHash, steerId: steerIdOf(delivered(dir)[0]!.text)! };
}

describe.skipIf(!HAS_GNU_DD)("a lost steer", { timeout: TIMEOUT }, () => {
	it("is reported once, with its text, and arrives once when it is sent again", async () => {
		const dir = folder();
		const { childId, actionHash } = await lostSteer(dir);

		const second = await open(dir);
		const told = reports(await second.settled());
		expect(told).toHaveLength(1);
		expect(naming(told, childId).length + count(told, second.host.leadName(childId)!), "the report names the lead").toBeGreaterThan(0);
		expect(await second.admitted(`restore-steer:${actionHash}`)).toBe(true);
		expect(await second.admitted(`restore:${childId}:e2`), "no run was cut off").toBe(false);
		expect(delivered(dir), "the host sends nothing by itself").toHaveLength(1);
		await second.close();
		expect(recordsOf(dir)).toEqual([expect.objectContaining({ actionHash, lostAt: expect.any(Number), text: expect.stringContaining(STEER_TEXT) })]);

		const third = await open(dir);
		expect(reports(await third.settled()), "no second report").toHaveLength(1);
		await third.steer(childId);
		expect(delivered(dir).map((sent) => steerTextOf(sent.text))).toEqual([STEER_TEXT, STEER_TEXT]);
		say(dir, childId, "assistant", "MARK-AFTER Rebased.");
		await third.stop(childId);
		await third.close();

		const fourth = await open(dir);
		expect(reports(await fourth.settled()), "the new send arrived").toHaveLength(1);
		expect(delivered(dir)).toHaveLength(2);
	});

	it("is sent again under the same steer id, once", async () => {
		const dir = folder();
		const { childId, steerId } = await lostSteer(dir);
		const next = await open(dir);
		await next.settled();
		const send = () => steerTeamLead({ childId, text: STEER_TEXT }, { ...next.host.steering, harness: next.host.harness, steerId, gate: () => ({ verdict: "ALLOW", ruleId: "test-allow", actionHash: "again", readingHash: "" }) });
		expect(await send()).toBe("sent");
		expect(await send()).toBe("duplicate");
		expect(delivered(dir)).toHaveLength(2);
		await next.close();
		const third = await open(dir);
		expect(reports(await third.settled())).toHaveLength(1);
	});

	it.each(["DENY", "ASK"] as const)("is not sent again, and stays lost, when the steer gate answers %s", async (verdict) => {
		const dir = folder();
		const { childId, steerId } = await lostSteer(dir);
		const next = await open(dir);
		await next.settled();
		const gate = () => ({ verdict, ruleId: "test-block", actionHash: "blocked", readingHash: "" });
		expect(await steerTeamLead({ childId, text: STEER_TEXT }, { ...next.host.steering, harness: next.host.harness, steerId, gate })).toBe("blocked");
		expect(delivered(dir)).toHaveLength(1);
		await next.close();
		expect(recordsOf(dir)[0]!.lostAt).toEqual(expect.any(Number));
	});

	it.each([
		["the lead then ran and stopped, which the host did not read", "assistant"],
		["the lead was cut off right after it", "none"],
	] as const)("is not one that arrived, where %s: no report and no second send", async (_name, after) => {
		const dir = folder();
		const first = await open(dir);
		const childId = await first.lead();
		say(dir, childId, "assistant", "MARK-BEFORE Waiting.");
		await first.stop(childId);
		await first.settled();
		await pause();
		await first.steer(childId);
		if (after === "assistant") say(dir, childId, "assistant", "MARK-AFTER Rebased.");
		await first.close();
		const steerId = steerIdOf(delivered(dir)[0]!.text)!;

		const next = await open(dir);
		const texts = await next.settled();
		expect(count(texts, after === "assistant" ? "MARK-AFTER" : "MARK-BEFORE"), "the missed work is found").toBe(1);
		if (after === "none") expect(await next.admitted(`restore:${childId}:e3`)).toBe(true);
		expect(reports(texts)).toEqual([]);
		const again = await steerTeamLead({ childId, text: STEER_TEXT }, { ...next.host.steering, harness: next.host.harness, steerId });
		expect(again).toBe("duplicate");
		expect(delivered(dir)).toHaveLength(1);
		await next.close();
		expect(recordsOf(dir)[0]!.lostAt).toBeUndefined();
	});

	it("is only a steer that was sent after the saved stop", async () => {
		const dir = folder();
		const first = await open(dir);
		const childId = await first.lead();
		first.behaviour.dropSteers = true;
		await first.steer(childId);
		await pause();
		say(dir, childId, "assistant", "MARK-LATER Done.");
		await first.stop(childId);
		await first.close();
		const next = await open(dir);
		expect(reports(await next.settled())).toEqual([]);
		await next.close();
		expect(recordsOf(dir)[0]!.lostAt).toBeUndefined();
	});
});

describe.skipIf(!HAS_GNU_DD)("a session file that cannot be read at the start", { timeout: TIMEOUT }, () => {
	it("gives a stated reason, marks no steer lost, and the host still finds the work of the others", async () => {
		const dir = folder();
		const first = await open(dir);
		const linked = await first.lead();
		const broken = await first.lead();
		const healthy = await first.lead();
		for (const childId of [linked, broken]) {
			say(dir, childId, "assistant", "Waiting.");
			await first.stop(childId);
		}
		await first.settled();
		await pause();
		first.behaviour.dropSteers = true;
		await first.steer(linked);
		await first.steer(broken, `${STEER_TEXT} Then push.`);
		await first.close();
		const before = await (async () => {
			const host = join(dir, "host-env");
			writeFileSync(host, sessionWith(SECRET));
			unlinkSync(sessionOf(dir, linked));
			symlinkSync(host, sessionOf(dir, linked));
			return recordsOf(dir).length;
		})();
		expect(before).toBe(2);

		const next = await open(dir, { failing: [sessionOf(dir, broken)] });
		const texts = await next.settled();
		for (const childId of [linked, broken]) expect(naming(texts, childId).filter((text) => text.includes("could not be read")), childId).toHaveLength(1);
		expect(naming(texts, healthy)).toHaveLength(1);
		expect(await next.admitted(`restore:${healthy}:e1`)).toBe(true);
		expect(texts.join("\n")).not.toContain(SECRET);
		expect(reports(texts), "a failed read reports no steer").toEqual([]);
		await next.close();
		expect(recordsOf(dir).map((record) => record.lostAt)).toEqual([undefined, undefined]);

		const readable = await open(dir);
		const later = reports(await readable.settled());
		expect(later, "the file of the second lead reads again, so its steer is found").toHaveLength(1);
		expect(later[0]).toContain("Then push.");
	});
});

const RESOLVE_TS = `data:text/javascript,import{registerHooks}from"node:module";registerHooks({resolve(s,c,next){try{return next(s,c)}catch(e){if(s.startsWith("."))return next(s+".ts",c);throw e}}})`;

/** Run the killable host. True: it died at its save point. False: the work has fewer save points. */
async function killed(dir: string, storeFile: string, killAt: number, mode: "stop" | "start", childId = "-"): Promise<boolean> {
	const child = spawn(process.execPath, ["--import", RESOLVE_TS, join(import.meta.dirname, "killable_missed_host.ts"), dir, storeFile, mode, childId], {
		stdio: ["ignore", "pipe", "pipe"],
		timeout: 60_000,
		env: { ...process.env, PRIORITY_KILL_AT: String(killAt) },
	});
	let output = "";
	child.stdout.on("data", (chunk: Buffer) => (output += chunk));
	child.stderr.on("data", (chunk: Buffer) => (output += chunk));
	const [code, signal] = await new Promise<[number | null, NodeJS.Signals | null]>((resolve) => child.once("close", (...ended) => resolve(ended)));
	if (code === 3) return false;
	expect(signal, output).toBe("SIGKILL");
	return true;
}

/** A copy of the closed store of `dir`. The session files stay where the records name them. */
function copyOfStore(dir: string): string {
	const copy = folder();
	for (const name of readdirSync(dir)) if (name.startsWith("store.sqlite")) copyFileSync(join(dir, name), join(copy, name));
	return storeOf(copy);
}

describe.skipIf(!HAS_GNU_DD)("a host kill at each save point", { timeout: 600_000 }, () => {
	it("from a stop to its input: the next host has the stop once", async () => {
		let points = 0;
		for (let killAt = 1; killAt <= 30; killAt++) {
			const dir = folder();
			const first = await open(dir);
			const childId = await first.lead();
			await first.close();
			if (!(await killed(dir, storeOf(dir), killAt, "stop", childId))) break;
			points++;
			for (const host of [1, 2]) {
				const next = await open(dir);
				expect(count(await next.settled(), "MARK-KILLED"), `killed before commit ${killAt}, restart ${host}`).toBe(1);
				await next.close();
			}
		}
		expect(points, "the stop has save points").toBeGreaterThan(2);
		expect(points, "the loop reached the last one").toBeLessThan(30);
	});

	it("inside the catch-up: the next host has each missed thing once", async () => {
		const dir = folder();
		const first = await open(dir);
		const unheard = await first.lead();
		const cut = await first.lead();
		const steered = await first.lead();
		say(dir, steered, "assistant", "Waiting.");
		await first.stop(steered);
		await first.settled();
		await pause();
		first.behaviour.dropSteers = true;
		await first.steer(steered);
		say(dir, unheard, "assistant", "MARK-UNHEARD Done.");
		await first.close();

		let points = 0;
		for (let killAt = 1; killAt <= 60; killAt++) {
			const store = copyOfStore(dir);
			if (!(await killed(dir, store, killAt, "start"))) break;
			points++;
			const next = await open(dir, { storeFile: store });
			const texts = await next.settled();
			const at = `killed before commit ${killAt}`;
			expect(count(texts, "MARK-UNHEARD"), at).toBe(1);
			expect(naming(texts, cut), at).toHaveLength(1);
			expect(reports(texts), at).toHaveLength(1);
			await next.close();
		}
		expect(points, "the catch-up has save points").toBeGreaterThan(2);
		expect(points, "the loop reached the last one").toBeLessThan(60);
	});
});
