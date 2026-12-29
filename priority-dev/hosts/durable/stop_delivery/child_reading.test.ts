import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { piSession } from "../coding_harness/pi/pi_session.ts";
import { loadAdmitHostInput, loadStartHost } from "../test_support/host_modules.ts";
import { fakeProcessPort, READ_OUTPUT } from "../test_support/process_port.ts";
import { LAST_RESPONSE, LEAF_ID, SESSION_FILE, SESSION_ID, SESSION_TEXT } from "../test_support/pi_session_file.ts";
import { SCRIPTED_MODEL, scriptedModel, type ScriptedModel } from "../test_support/scripted_model.ts";
import {
	loadChildReadingRequestId,
	loadNewestLeafId,
	loadQuoteTeamLeadData,
	loadReadStop,
	childReading,
	type TranscriptRef,
} from "../test_support/stop_delivery_modules.ts";
import { context, textsOf, waitUntil } from "../test_support/transcript_reader.ts";
import { safeReadArgv } from "../test_support/session_read_argv.ts";

// A test that proves "no second input" must let a real Durable run finish first: no event says that nothing else will come.
function settle(ms: number): Promise<void> {
	const { promise, resolve } = Promise.withResolvers<void>();
	setTimeout(resolve, ms);
	return promise;
}
const REF: TranscriptRef = { route: "R2a", machine: "lightning", sessionFile: SESSION_FILE };
const CHILD_ID = "team-lead-7";

describe("readStop, one stop of a team lead on route R2a", () => {
	it("runs `priority read` on the session file through the process port, once, with no time limit", async () => {
		const readStop = await loadReadStop();
		const { port, calls } = fakeProcessPort({ [SESSION_FILE]: SESSION_TEXT });
		await readStop(port, REF, CHILD_ID, piSession);
		const reads = calls.filter((call) => call.argv.includes("priority") && call.argv.includes("read"));
		expect(reads).toHaveLength(1);
		expect(reads[0]?.argv).toContain(SESSION_FILE);
		expect(reads[0]?.timeoutMs).toBeUndefined();
	});

	it("gives a child.reading with the ids of the team lead, the session, and the leaf that `priority read` named", async () => {
		const readStop = await loadReadStop();
		const { port } = fakeProcessPort({ [SESSION_FILE]: SESSION_TEXT });
		const stop = await readStop(port, REF, CHILD_ID, piSession);
		expect(stop.type).toBe("child.reading");
		expect(stop.childId).toBe(CHILD_ID);
		expect(stop.sessionId).toBe(SESSION_ID);
		expect(stop.leafId).toBe(LEAF_ID);
	});

	it("holds the Reading that `priority read` printed", async () => {
		const readStop = await loadReadStop();
		const { port } = fakeProcessPort({ [SESSION_FILE]: SESSION_TEXT });
		const { reading } = await readStop(port, REF, CHILD_ID, piSession);
		expect(reading.state).toBe("done");
		expect(reading.sessionId).toBe(SESSION_ID);
		expect(reading.result).toEqual({
			status: READ_OUTPUT.status,
			needs_human: READ_OUTPUT.needs_human,
			priority: READ_OUTPUT.priority,
			steps: READ_OUTPUT.steps,
			abstain: null,
		});
		expect(reading.host).toBe("pi");
		expect(reading.dialect).toBe("pi");
		expect(reading.score_holds).toBe(false);
	});

	it("holds the full last response: the text blocks of the last assistant message, joined by a newline, with no thinking and no cut", async () => {
		const readStop = await loadReadStop();
		const { port } = fakeProcessPort({ [SESSION_FILE]: SESSION_TEXT });
		const stop = await readStop(port, REF, CHILD_ID, piSession);
		expect(LAST_RESPONSE.length).toBeGreaterThan(15_000);
		expect(stop.lastResponse).toBe(LAST_RESPONSE);
		expect(stop.lastResponse).not.toContain("SECRET-THOUGHTS");
		expect(stop.lastResponse).not.toContain("Working on the queue now.");
	});

	it("holds the transcript ref that it was given, route R2a with the machine and the session file", async () => {
		const readStop = await loadReadStop();
		const { port } = fakeProcessPort({ [SESSION_FILE]: SESSION_TEXT });
		const stop = await readStop(port, REF, CHILD_ID, piSession);
		expect(stop.transcriptRef).toEqual({ route: "R2a", machine: "lightning", sessionFile: SESSION_FILE });
	});

	it("gives the same readingHash for the same Reading, and another for a different Reading", async () => {
		const readStop = await loadReadStop();
		const first = await readStop(fakeProcessPort({ [SESSION_FILE]: SESSION_TEXT }).port, REF, CHILD_ID, piSession);
		const again = await readStop(fakeProcessPort({ [SESSION_FILE]: SESSION_TEXT }).port, REF, CHILD_ID, piSession);
		const changed = await readStop(
			fakeProcessPort({ [SESSION_FILE]: SESSION_TEXT }, { ...READ_OUTPUT, priority: "P3", status: "done" }).port,
			REF,
			CHILD_ID,
			piSession,
		);
		expect(typeof first.readingHash).toBe("string");
		expect(first.readingHash.length).toBeGreaterThan(0);
		expect(again.readingHash).toBe(first.readingHash);
		expect(changed.readingHash).not.toBe(first.readingHash);
	});

	it("rejects when `priority read` fails, and gives no child.reading", async () => {
		const readStop = await loadReadStop();
		const { port } = fakeProcessPort({});
		await expect(readStop(port, REF, CHILD_ID, piSession)).rejects.toThrow();
	});
});

describe("childReadingRequestId", () => {
	it("is child.reading:<sessionId>:<leafId>", async () => {
		const childReadingRequestId = await loadChildReadingRequestId();
		expect(childReadingRequestId(childReading({ sessionId: "sess-9", leafId: "leaf-3" }))).toBe("child.reading:sess-9:leaf-3");
	});

	it("is the same for a repeat leaf id, whatever else the stop holds", async () => {
		const childReadingRequestId = await loadChildReadingRequestId();
		const first = childReading({ readingHash: "hash-1", lastResponse: "first text" });
		const repeat = childReading({ readingHash: "hash-2", lastResponse: "second text", childId: "team-lead-8" });
		expect(childReadingRequestId(repeat)).toBe(childReadingRequestId(first));
	});

	it("differs for another leaf, and for another session", async () => {
		const childReadingRequestId = await loadChildReadingRequestId();
		const base = childReadingRequestId(childReading());
		expect(childReadingRequestId(childReading({ leafId: "m9" }))).not.toBe(base);
		expect(childReadingRequestId(childReading({ sessionId: "sess-2" }))).not.toBe(base);
	});
});

describe("a stop of a team lead reaches the orchestrator once", () => {
	let dir: string;
	let model: ScriptedModel;
	const open: Harness[] = [];

	beforeEach(async () => {
		dir = await mkdtemp(join(tmpdir(), "child-reading-"));
		model = scriptedModel();
	});

	afterEach(async () => {
		for (const harness of open.splice(0)) await harness.close(context);
		await rm(dir, { recursive: true, force: true });
	});

	async function start() {
		const startHost = await loadStartHost();
		const host = await startHost({ storeFile: join(dir, "store.sqlite"), model: SCRIPTED_MODEL, models: model.models });
		open.push(host.harness);
		return host;
	}

	/** The host side of one stop: read it, quote it, admit it under its request id. */
	async function deliverStop(host: { harness: Harness; orchestratorId: string }): Promise<string> {
		const [readStop, quoteTeamLeadData, childReadingRequestId, admitHostInput] = await Promise.all([
			loadReadStop(),
			loadQuoteTeamLeadData(),
			loadChildReadingRequestId(),
			loadAdmitHostInput(),
		]);
		const { port } = fakeProcessPort({ [SESSION_FILE]: SESSION_TEXT });
		const stop = await readStop(port, REF, CHILD_ID, piSession);
		const requestId = childReadingRequestId(stop);
		await admitHostInput(host.harness, host.orchestratorId, quoteTeamLeadData(stop), requestId);
		return requestId;
	}

	const stopInputs = (host: { harness: Harness; orchestratorId: string }) =>
		textsOf(host.harness, host.orchestratorId, "user").then((texts) => texts.filter((text) => text.includes("<team-lead-data")));

	it("admits one input whose text holds the Reading and the full last response inside one data block", async () => {
		const host = await start();
		await deliverStop(host);
		const inputs = await waitUntil(
			() => stopInputs(host),
			(found) => found.length === 1,
		);
		expect(inputs).toHaveLength(1);
		const input = inputs[0] as string;
		const opening = input.indexOf(`<team-lead-data childId="${CHILD_ID}">`);
		const closing = input.indexOf("</team-lead-data>");
		expect(opening).toBeGreaterThanOrEqual(0);
		expect(closing).toBeGreaterThan(opening);
		expect(input.split("</team-lead-data>")).toHaveLength(2);
		const block = input.slice(opening, closing);
		expect(block).toContain(LAST_RESPONSE);
		expect(block).toContain("waiting_answer");
		expect(block).toContain(SESSION_FILE);
		expect(block).toContain("R2a");
	});

	it("admits no second input when the same stop arrives again, one after the other", async () => {
		const host = await start();
		const first = await deliverStop(host);
		await waitUntil(
			() => textsOf(host.harness, host.orchestratorId, "assistant"),
			(texts) => texts.some((text) => text.startsWith("Heard: <team-lead-data")),
		);
		const second = await deliverStop(host);
		await settle(300);
		expect(second).toBe(first);
		expect(await stopInputs(host)).toHaveLength(1);
		expect(model.calls.filter((call) => call.lastText.includes("<team-lead-data"))).toHaveLength(1);
	});

	it("admits no second input when the same stop arrives twice at the same time", async () => {
		const host = await start();
		await Promise.all([deliverStop(host), deliverStop(host)]);
		await waitUntil(
			() => textsOf(host.harness, host.orchestratorId, "assistant"),
			(texts) => texts.some((text) => text.startsWith("Heard: <team-lead-data")),
		);
		await settle(300);
		expect(await stopInputs(host)).toHaveLength(1);
	});

	it("admits no second input when the same stop arrives again after a host restart", async () => {
		const first = await start();
		await deliverStop(first);
		await waitUntil(
			() => textsOf(first.harness, first.orchestratorId, "assistant"),
			(texts) => texts.some((text) => text.startsWith("Heard: <team-lead-data")),
		);
		await first.harness.close(context);
		open.splice(open.indexOf(first.harness), 1);
		model = scriptedModel();
		const second = await start();
		await deliverStop(second);
		await settle(300);
		expect(await stopInputs(second)).toHaveLength(1);
		expect(model.calls.filter((call) => call.lastText.includes("<team-lead-data"))).toHaveLength(0);
	});

	it("admits a new input for a later leaf of the same session", async () => {
		const host = await start();
		await deliverStop(host);
		await waitUntil(
			() => stopInputs(host),
			(found) => found.length === 1,
		);
		const [quoteTeamLeadData, childReadingRequestId, admitHostInput] = await Promise.all([
			loadQuoteTeamLeadData(),
			loadChildReadingRequestId(),
			loadAdmitHostInput(),
		]);
		const later = childReading({ leafId: "m9", lastResponse: "A later answer." });
		await admitHostInput(host.harness, host.orchestratorId, quoteTeamLeadData(later), childReadingRequestId(later));
		const inputs = await waitUntil(
			() => stopInputs(host),
			(found) => found.length === 2,
		);
		expect(inputs).toHaveLength(2);
	});
});

describe("newestLeafId", () => {
	const HEADER = JSON.stringify({ type: "session", version: 3, id: SESSION_ID, cwd: "/work/app" });
	const message = (id: string) => JSON.stringify({ type: "message", id, parentId: null, message: { role: "user", content: "hi" } });

	it("gives the id of the newest entry of the session file", async () => {
		const newestLeafId = await loadNewestLeafId();
		const { port } = fakeProcessPort({ [SESSION_FILE]: SESSION_TEXT });
		expect(await newestLeafId(port, SESSION_FILE, piSession)).toBe(LEAF_ID);
	});

	it("reads the file once, with the safe read, and runs nothing else", async () => {
		const newestLeafId = await loadNewestLeafId();
		const { port, calls } = fakeProcessPort({ [SESSION_FILE]: SESSION_TEXT });
		await newestLeafId(port, SESSION_FILE, piSession);
		expect(calls.map((call) => call.argv)).toEqual([safeReadArgv(SESSION_FILE)]);
	});

	it("follows the file when the session grows: a later entry gives a later id", async () => {
		const newestLeafId = await loadNewestLeafId();
		const { port } = fakeProcessPort({ [SESSION_FILE]: `${SESSION_TEXT}${message("m5")}\n` });
		expect(await newestLeafId(port, SESSION_FILE, piSession)).toBe("m5");
	});

	it("skips a blank last line and a half-written last line", async () => {
		const newestLeafId = await loadNewestLeafId();
		const text = `${HEADER}\n${message("m1")}\n${message("m2")}\n{"type":"message","id":"m3","mess`;
		const { port } = fakeProcessPort({ [SESSION_FILE]: `${text}\n\n` });
		expect(await newestLeafId(port, SESSION_FILE, piSession)).toBe("m2");
	});

	it("does not take the session id of the header for a leaf: a file with only the header has no leaf", async () => {
		const newestLeafId = await loadNewestLeafId();
		const { port } = fakeProcessPort({ [SESSION_FILE]: `${HEADER}\n` });
		await expect(newestLeafId(port, SESSION_FILE, piSession)).rejects.toThrow();
	});

	it("rejects for an empty file, and for a file that cannot be read", async () => {
		const newestLeafId = await loadNewestLeafId();
		await expect(newestLeafId(fakeProcessPort({ [SESSION_FILE]: "" }).port, SESSION_FILE, piSession)).rejects.toThrow();
		await expect(newestLeafId(fakeProcessPort({}).port, SESSION_FILE, piSession)).rejects.toThrow();
	});
});
