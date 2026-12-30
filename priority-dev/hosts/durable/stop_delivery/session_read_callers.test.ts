// Slice 10, E2: each function of the host that takes text from a session file refuses a link and a pipe, with real programs.
// `session_transcript` gives lines to the model, the sent-once check looks for a steer, and the route takes the leaf of a stop.
import { describe, expect, it } from "vitest";
import { piSession } from "../coding_harness/pi/pi_session.ts";
import { steerWasSent } from "../steer_delivery/steer_sent_once.ts";
import { linkedSession, SECRET } from "../test_support/linked_session.ts";
import { HAS_GNU_DD, realPort } from "../test_support/real_machine.ts";
import { sessionTranscript } from "../transcript_lookup/session_transcript_tool.ts";
import { newestLeafId } from "./child_reading.ts";
import type { ProcessPort } from "../../../core/host_ports.ts";

const callers: [string, (ports: ProcessPort, file: string) => Promise<unknown>][] = [
	["session_transcript", (ports, sessionFile) => sessionTranscript(ports, { route: "R2a", sessionFile })],
	["the sent-once check of a steer", (ports, sessionFile) => steerWasSent(ports, { route: "R2a", sessionFile }, "id-1", piSession)],
	["the leaf of a stop", (ports, file) => newestLeafId(ports, file, piSession)],
];

describe.skipIf(!HAS_GNU_DD).each(callers)("%s", { timeout: 20_000 }, (_name, read) => {
	it("reads a regular session file", async () => {
		const s = await linkedSession();
		await expect(read(realPort().port, s.file)).resolves.toBeTruthy();
	});

	it.each(["link", "pipe"] as const)("rejects when the session file is a %s, and does not hang", async (kind) => {
		const s = await linkedSession();
		await s[kind]();
		const machine = realPort();
		const outcome = await read(machine.port, s.file).then(
			(value) => `read ${JSON.stringify(value)}`,
			(error: unknown) => `rejected: ${String(error)}`,
		);
		expect(outcome).toMatch(/^rejected: /);
		expect(outcome).not.toContain(SECRET);
		expect(machine.timedOut).toEqual([]);
	});
});
