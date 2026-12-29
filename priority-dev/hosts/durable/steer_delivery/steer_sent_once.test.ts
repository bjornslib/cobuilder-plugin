import { describe, expect, it } from "vitest";
import { piSession } from "../coding_harness/pi/pi_session.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { loadSteerWasSent, messageLine, sessionTextAt, sessionTextWithEarlier, STOP_LEAF, TEAM_LEAD_FILE, toolResultLine } from "../test_support/steer_gate_modules.ts";

// openrig-borrowings slice 2 (ADR-0065): a steer is found by its id, in the whole session file of the lead. It needs no leaf and no
// reading. Only a user message counts: a lead can read its own lead thread, and so see the id before the steer reaches it.

const REF = { route: "R2a", machine: "lightning", sessionFile: TEAM_LEAD_FILE } as const;
const portFor = (text: string) => fakeProcessPort({ [TEAM_LEAD_FILE]: text });
const ID = "steer-id-41";
const lineOf = (id: string) => `From your orchestrator, in your lead thread (steer ${id}):\nRun the tests again.`;

const wasSent = async (session: string, id = ID) => (await loadSteerWasSent())(portFor(session).port, REF, id, piSession);

describe("steerWasSent", () => {
	it.each([
		["a user message holds the id", sessionTextAt([messageLine("m5", STOP_LEAF, "user", lineOf(ID))])],
		["the text blocks of a user message hold the id", sessionTextAt([messageLine("m5", STOP_LEAF, "user", [{ type: "text", text: lineOf(ID) }])])],
		["the id sits before the newest stop", sessionTextWithEarlier(lineOf(ID))],
		["the file is of a first run, with no stop", `${messageLine("m1", null, "user", lineOf(ID))}\n`],
	])("is true when %s", async (_name, session) => {
		await expect(wasSent(session)).resolves.toBe(true);
	});

	it.each([
		["no message holds it", sessionTextAt()],
		["only the same words of another steer are there", sessionTextAt([messageLine("m5", STOP_LEAF, "user", lineOf("steer-id-7"))])],
		["only an id that starts with it is there", sessionTextAt([messageLine("m5", STOP_LEAF, "user", lineOf(`${ID}9`))])],
		["only an assistant message holds it", sessionTextAt([messageLine("m5", STOP_LEAF, "assistant", [{ type: "text", text: lineOf(ID) }])])],
		["only a tool result holds it", sessionTextAt([toolResultLine("m5", STOP_LEAF, lineOf(ID))])],
	])("is false when %s", async (_name, session) => {
		await expect(wasSent(session)).resolves.toBe(false);
	});

	it("throws when the session file cannot be read, so that the tool does not send on a guess", async () => {
		const steerWasSent = await loadSteerWasSent();
		await expect(steerWasSent(fakeProcessPort({}).port, REF, ID, piSession)).rejects.toThrow("No such file or directory");
	});

	it("throws when the transcript ref names no session file", async () => {
		const steerWasSent = await loadSteerWasSent();
		await expect(steerWasSent(portFor(sessionTextAt()).port, { route: "R2a" }, ID, piSession)).rejects.toThrow("session file");
	});
});
