import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { ASKED_TEXT, askedSteer, press } from "../test_support/engineer_press_scene.ts";
import { fakeTeamLeadMachine } from "../test_support/fake_team_lead_machine.ts";
import { loadWaitingWorkReport } from "../test_support/host_modules.ts";
import { loadStartOversightHost, STEERABLE_READ_OUTPUT } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { loadReplyAskGate, sessionTextAt } from "../test_support/steer_gate_modules.ts";
import { steerTextOf } from "../test_support/steer_message.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import { steeringModel } from "../test_support/steering_model.ts";
import { context } from "../test_support/transcript_reader.ts";

// Slice 36 of priority-dev-board: after a host restart, an Allow press starts the team lead through the real RPC route and writes the steer
// to its stdin. Only the process `open` and the commands of the two machines are fakes.

beforeEach(() => resetOpened());

const TIMEOUT = 90_000;

/** One host run on `store`. `files` holds the session files that the second machine reads. */
async function startRun(store: string, files: Record<string, string>) {
	const create = await loadCreateRpcTeamLeadRoute();
	const route = create({ machine: fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess), sessionDir: "/tmp/priority-dev" } as Parameters<typeof create>[0]);
	const host = await (await loadStartOversightHost())({
		storeFile: store,
		model: SCRIPTED_MODEL,
		models: steeringModel((stop, index) => (index === 0 ? askedSteer(stop) : undefined)).models,
		route,
		ports: fakeProcessPort(files, STEERABLE_READ_OUTPUT).port,
		notifier: (await fakeNotifier(store)).notifier,
		now: () => 111,
		gate: await loadReplyAskGate(),
	});
	let closed = false;
	const close = async () => {
		if (!closed) await host.harness.close(context);
		closed = true;
	};
	onTestFinished(close);
	return { host, close };
}

describe("Allow after a host restart, through the RPC route", () => {
	it("opens one process on the session file, writes only the steer to it, and gives sent; a failed open gives error", { timeout: TIMEOUT }, async () => {
		const store = join(mkdtempSync(join(tmpdir(), "press-route-")), "store.sqlite");
		const files: Record<string, string> = {};
		const waitingWorkReport = await loadWaitingWorkReport();
		const items = () => waitingWorkReport(store).attention as { actionHash: string }[];
		const first = await startRun(store, files);
		const { sessionFile } = await first.host.startTeamLead("Fix the reader");
		files[sessionFile] = sessionTextAt();
		opened.calls[0]!.process.emitStdout(`${JSON.stringify({ type: "agent_settled" })}\n`);
		await vi.waitFor(() => expect(items()).toHaveLength(1), 10_000);
		const hash = items()[0]!.actionHash;
		await first.close();
		resetOpened();

		const second = await startRun(store, files);
		opened.failWith = new Error("fake: the machine did not start the lead");
		expect(await press(second.host, hash, "allow")).toBe("error");
		expect(items()).toHaveLength(1);

		opened.failWith = undefined;
		const pressed = press(second.host, hash, "allow");
		const written = () => (opened.calls[0]?.process.written ?? []).map((line) => piHarness.steerLine(steerTextOf((JSON.parse(line) as { message: string }).message)));
		await vi.waitFor(() => expect(written()).toEqual([piHarness.steerLine(ASKED_TEXT)]), 10_000);
		expect(opened.calls.map((call) => call.options.argv.at(-1))).toEqual([sessionFile]);
		opened.calls[0]!.process.emitStdout(`${JSON.stringify({ type: "response", command: "prompt", success: true, data: { disposition: "started" } })}\n`);
		expect(await pressed).toBe("sent");
		expect(items()).toEqual([]);
	});
});
