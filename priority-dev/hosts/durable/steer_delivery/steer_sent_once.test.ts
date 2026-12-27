import { describe, expect, it } from "vitest";
import { piSession } from "../coding_harness/pi/pi_session.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import {
	CONTINUE_TEXT,
	loadSteerWasSent,
	messageLine,
	sessionTextAt,
	sessionTextWithEarlier,
	STOP_LEAF,
	TEAM_LEAD_FILE,
	toolResultLine,
} from "../test_support/steer_gate_modules.ts";

// Slice 9, send once on route R2a. An RPC `steer` has no request id, so after a restart the tool looks for the steer in the session file
// before it sends again. Slice 5 measured it: Pi stores the steer once, as the user message that it takes from the queue (count 1 after the
// steer and after a restart). The shape that these tests pin is the reading of slice 9:
//   - a steer counts when a `message` entry with role `user` AFTER the entry of the stop (`afterLeafId`) holds the text,
//     as a string or as the text blocks of its content joined;
//   - the same text earlier in the file (a steer of an older stop), in an assistant message, or in a tool result does not count;
//   - the file is read with `cat <sessionFile>` through the ProcessPort, and a read that fails throws, so the tool never guesses "not sent".

const REF = { route: "R2a", machine: "lightning", sessionFile: TEAM_LEAD_FILE } as const;
const portFor = (text: string) => fakeProcessPort({ [TEAM_LEAD_FILE]: text });

describe("steerWasSent", () => {
	it("is true when a user message after the stop holds the text as a string", async () => {
		const steerWasSent = await loadSteerWasSent();
		const { port } = portFor(sessionTextAt([messageLine("m5", STOP_LEAF, "user", CONTINUE_TEXT)]));
		expect(await steerWasSent(port, REF, STOP_LEAF, CONTINUE_TEXT, piSession)).toBe(true);
	});

	it("is true when the text sits in the text blocks of a user message", async () => {
		const steerWasSent = await loadSteerWasSent();
		const line = messageLine("m5", STOP_LEAF, "user", [{ type: "text", text: CONTINUE_TEXT }]);
		const { port } = portFor(sessionTextAt([line]));
		expect(await steerWasSent(port, REF, STOP_LEAF, CONTINUE_TEXT, piSession)).toBe(true);
	});

	it("is true when the user message holds more than the steer text", async () => {
		const steerWasSent = await loadSteerWasSent();
		const line = messageLine("m5", STOP_LEAF, "user", `${CONTINUE_TEXT}\n(queued steer)`);
		const { port } = portFor(sessionTextAt([line]));
		expect(await steerWasSent(port, REF, STOP_LEAF, CONTINUE_TEXT, piSession)).toBe(true);
	});

	it("finds a text with a line break and a quote, which the file stores escaped", async () => {
		const steerWasSent = await loadSteerWasSent();
		const text = 'Run "npm test"\nthen report the count.';
		const { port } = portFor(sessionTextAt([messageLine("m5", STOP_LEAF, "user", text)]));
		expect(await steerWasSent(port, REF, STOP_LEAF, text, piSession)).toBe(true);
	});

	it("is true when the file holds the text twice", async () => {
		const steerWasSent = await loadSteerWasSent();
		const lines = [messageLine("m5", STOP_LEAF, "user", CONTINUE_TEXT), messageLine("m6", "m5", "user", CONTINUE_TEXT)];
		const { port } = portFor(sessionTextAt(lines));
		expect(await steerWasSent(port, REF, STOP_LEAF, CONTINUE_TEXT, piSession)).toBe(true);
	});

	it("is false when no entry after the stop holds the text", async () => {
		const steerWasSent = await loadSteerWasSent();
		const { port } = portFor(sessionTextAt([messageLine("m5", STOP_LEAF, "user", "Something else entirely.")]));
		expect(await steerWasSent(port, REF, STOP_LEAF, CONTINUE_TEXT, piSession)).toBe(false);
	});

	it("is false when the file ends at the stop", async () => {
		const steerWasSent = await loadSteerWasSent();
		const { port } = portFor(sessionTextAt());
		expect(await steerWasSent(port, REF, STOP_LEAF, CONTINUE_TEXT, piSession)).toBe(false);
	});

	it("is false when the same text sits only before the stop: it was the steer of an older stop", async () => {
		const steerWasSent = await loadSteerWasSent();
		const { port } = portFor(sessionTextWithEarlier(CONTINUE_TEXT));
		expect(await steerWasSent(port, REF, STOP_LEAF, CONTINUE_TEXT, piSession)).toBe(false);
	});

	it("is false when only an assistant message after the stop holds the text", async () => {
		const steerWasSent = await loadSteerWasSent();
		const line = messageLine("m5", STOP_LEAF, "assistant", [{ type: "text", text: `I will say: ${CONTINUE_TEXT}` }]);
		const { port } = portFor(sessionTextAt([line]));
		expect(await steerWasSent(port, REF, STOP_LEAF, CONTINUE_TEXT, piSession)).toBe(false);
	});

	it("is false when only a tool result after the stop holds the text", async () => {
		const steerWasSent = await loadSteerWasSent();
		const { port } = portFor(sessionTextAt([toolResultLine("m5", STOP_LEAF, CONTINUE_TEXT)]));
		expect(await steerWasSent(port, REF, STOP_LEAF, CONTINUE_TEXT, piSession)).toBe(false);
	});

	it("reads the session file once, with `cat <file>`", async () => {
		const steerWasSent = await loadSteerWasSent();
		const { port, calls } = portFor(sessionTextAt());
		await steerWasSent(port, REF, STOP_LEAF, CONTINUE_TEXT, piSession);
		expect(calls.map((call) => call.argv)).toEqual([["cat", TEAM_LEAD_FILE]]);
	});

	it("throws when the session file cannot be read, so that the tool does not send on a guess", async () => {
		const steerWasSent = await loadSteerWasSent();
		const { port } = fakeProcessPort({});
		await expect(steerWasSent(port, REF, STOP_LEAF, CONTINUE_TEXT, piSession)).rejects.toThrow();
	});

	it("throws when the transcript ref names no session file", async () => {
		const steerWasSent = await loadSteerWasSent();
		const { port } = portFor(sessionTextAt());
		await expect(steerWasSent(port, { route: "R2a" }, STOP_LEAF, CONTINUE_TEXT, piSession)).rejects.toThrow();
	});
});
