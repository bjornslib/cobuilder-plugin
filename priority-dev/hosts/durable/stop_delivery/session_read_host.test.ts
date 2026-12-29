// Slice 10, E2, "Host wiring": the stop of a team lead whose session file is a link or a pipe. No text of the target reaches the model, the
// store, or the page, and the reader gets no path that the team lead can change.
//
// Contract: `priority read` gets a copy of the session file under `<jobsRoot>/.host/<childId>/`, never the session file itself.
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { conversationView } from "../conversation_view/conversation_route.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { gatedModel } from "../test_support/gated_model.ts";
import { linkedSession, SECRET } from "../test_support/linked_session.ts";
import { fakeRoute, STEERABLE_READ_OUTPUT } from "../test_support/oversight_modules.ts";
import { priorityStub } from "../test_support/priority_stub.ts";
import { HAS_GNU_DD, realPort } from "../test_support/real_machine.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { CHILD_ID } from "../test_support/steer_gate_modules.ts";
import { context, textsOf, waitUntil } from "../test_support/transcript_reader.ts";
import { type OversightHostOptions, startOversightHost } from "../team_lead_oversight/oversight_host.ts";

/** The real oversight host with one team lead, real programs on the machine of the team leads, and a stub `priority`. */
async function open() {
	const session = await linkedSession("The reader queue is fixed.");
	const storeFile = join(mkdtempSync(join(tmpdir(), "session-read-host-")), "store.sqlite");
	const stub = priorityStub(STEERABLE_READ_OUTPUT);
	const machine = realPort({ bin: [stub.bin] });
	const fake = fakeRoute();
	const route = { ...fake.route, start: async () => ({ childId: CHILD_ID, sessionFile: session.file }) };
	const model = gatedModel();
	const options = { storeFile, model: SCRIPTED_MODEL, models: model.models, route, ports: machine.port, notifier: (await fakeNotifier(storeFile)).notifier, every: () => () => {}, jobsRoot: session.jobsRoot };
	const host = await startOversightHost(options as OversightHostOptions);
	onTestFinished(async () => {
		model.release();
		await host.harness.close(context);
	});
	await host.startTeamLead("Fix the reader queue");
	return {
		session,
		stub,
		machine,
		model,
		stop: () => fake.stop("m4").catch(() => {}),
		inputs: () => waitUntil(() => textsOf(host.harness, host.orchestratorId, "user"), (texts) => texts.some((text) => text.includes(CHILD_ID))),
		/** Every text that the page can show of the conversations. */
		async page() {
			const view = async (url: string) => (await conversationView("GET", url, { host, storeFile }))!.body;
			const list = (await view("/api/conversations")) as { id: string }[];
			return JSON.stringify([list, ...(await Promise.all(list.map(({ id }) => view(`/api/conversation/${encodeURIComponent(id)}`))))]);
		},
		store: () => readdirSync(dirname(storeFile), { withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => readFileSync(join(dirname(storeFile), entry.name), "latin1")).join("\n"),
	};
}

/** The reading runs beside the stop, so a test that expects none gives it time to start. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 1500));

describe.skipIf(!HAS_GNU_DD)("the stop of a team lead", { timeout: 40_000 }, () => {
	it("gives `priority read` a copy in the host folder of the lead, with the text of the session file", async () => {
		const host = await open();
		await host.stop();
		const [read] = await waitUntil(async () => host.stub.calls("read"), (calls) => calls.length > 0);
		expect(read?.[1]?.startsWith(join(host.session.jobsRoot, ".host", CHILD_ID, "/")), read?.[1]).toBe(true);
		expect(host.stub.seen()).toContain("The reader queue is fixed.");
		expect((await host.inputs()).join("\n")).toContain("The reader queue is fixed.");
	});

	it.each(["link", "pipe"] as const)("with a %s as its session file arrives as unread, and no reader runs on it", async (kind) => {
		const host = await open();
		await host.session[kind]();
		await host.stop();
		expect((await host.inputs()).join("\n")).toContain(CHILD_ID);
		await settle();
		expect(host.stub.calls("read")).toEqual([]);
		expect(host.stub.calls("advance")).toEqual([]);
		expect(host.machine.timedOut).toEqual([]);
		expect(host.model.requests.map((request) => request.all).join("\n")).not.toContain(SECRET);
		expect(await host.page()).not.toContain(SECRET);
		expect(host.store()).not.toContain(SECRET);
		expect(host.stub.seen()).not.toContain(SECRET);
	});
});
