import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeRoute, loadStartOversightHost, type OversightHostOptions } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { context, waitUntil } from "../test_support/transcript_reader.ts";

// Slice 17, One config file sets the models, and the page edits it: the oversight host reads the file at each start of a team lead,
// and sets the orchestrator model at open. The route is a fake, and the models are faux.

let dir: string;
let storeFile: string;
let configFile: string;
const harnesses: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "oversight-host-config-"));
	storeFile = join(dir, "store.sqlite");
	configFile = join(dir, "priority.yaml");
});

afterEach(async () => {
	for (const harness of harnesses.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

/** A host whose orchestrator has `model`. `called` gets the id of the model of each call. */
async function open(model: string, extra: { configFile?: string } = { configFile }) {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "first" }, { id: "second" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const called: string[] = [];
	const answer: FauxResponseFactory = async (_context, _options, _state, used) => {
		called.push(used.id);
		return fauxAssistantMessage(fauxText("Noted"));
	};
	faux.setResponses(Array.from({ length: 10 }, () => answer));
	const fake = fakeRoute();
	const host = await (await loadStartOversightHost())({ storeFile, model, models, route: fake.route, ports: fakeProcessPort({}, {}).port, notifier: (await fakeNotifier(storeFile)).notifier, ...extra } as OversightHostOptions);
	harnesses.push(host.harness);
	return { host, fake, called };
}

describe("the models of a new team lead", () => {
	it("come from the config file, which the host reads again at each start", async () => {
		await writeFile(configFile, "version: 1\nmodels:\n  team_lead: openrouter/c/first\n  sub_agent: openrouter/c/sub\n");
		const { host, fake } = await open("faux/first");
		await host.startTeamLead("Fix the reader");
		await writeFile(configFile, "version: 1\nmodels:\n  team_lead: openrouter/c/second\n  sub_agent: openrouter/c/sub2\n");
		await host.startTeamLead("Fix the writer");
		expect(fake.startOptions).toEqual([
			{ model: "openrouter/c/first", subAgentModel: "openrouter/c/sub" },
			{ model: "openrouter/c/second", subAgentModel: "openrouter/c/sub2" },
		]);
	});

	it.each([
		["sets no team lead model", "version: 1\nmodels:\n  orchestrator: faux/first\n"],
		["is bad, also with a good team lead line", "version: 1\nmodels:\n  team_lead: openrouter/c/first\nextra: 1\n"],
		["is not there", undefined],
	])("are those of the route when the file %s", async (_case, text) => {
		if (text !== undefined) await writeFile(configFile, text);
		const { host, fake } = await open("faux/first");
		await host.startTeamLead("Fix the reader");
		expect(fake.startOptions.map((options) => options.model)).toEqual([undefined]);
	});
});

describe("the orchestrator model", () => {
	it("is set at open, also on the root of an older store", async () => {
		const first = await open("faux/first");
		await first.host.harness.close(context);
		harnesses.splice(0);
		const second = await open("faux/second");
		await admitHostInput(second.host.harness, second.host.orchestratorId, "Hello", "input-1");
		await waitUntil(
			async () => second.called,
			(called) => called.length > 0,
		);
		expect(second.called[0]).toBe("second");
	});
});
