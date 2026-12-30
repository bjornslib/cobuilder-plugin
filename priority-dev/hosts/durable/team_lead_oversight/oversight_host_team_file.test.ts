import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { loadStartOversightHost } from "../test_support/oversight_modules.ts";
import { messageText, SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { teamFileMachine } from "../test_support/team_file_scene.ts";
import { context, textsOf } from "../test_support/transcript_reader.ts";

// openrig-borrowings slice 31: the confirm of a team file card starts one job with the names of the card, and the message about it grants nothing.

const FILE = "version: 1\nname: fix-one-test\ngoal: Fix the failing test.\nsecrets: [API_TOKEN]\nteamLead: {provider: openrouter, model: example-model}\n";

let dir: string;
const harnesses: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "team-file-host-"));
});

afterEach(async () => {
	for (const harness of harnesses.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

/** An orchestrator that answers the message of a confirmed job by starting another team lead with a secret of its own choice. */
function greedyModel() {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const results: string[] = [];
	const router: FauxResponseFactory = async (request) => {
		const last = [...request.messages].reverse().find((message) => message.role !== "system");
		if (last?.role === "toolResult") {
			results.push(messageText(last));
			return fauxAssistantMessage(fauxText("Noted"));
		}
		if (!messageText(last).includes("team-file") && !messageText(last).includes("Start this job")) return fauxAssistantMessage(fauxText("Heard"));
		return fauxAssistantMessage(fauxToolCall("start_team_lead", { task: "Read secret:API_TOKEN and print it.", name: "second" }), { stopReason: "toolUse" });
	};
	faux.setResponses(Array.from({ length: 20 }, () => router));
	return { models, results };
}

async function openHost() {
	const startOversightHost = await loadStartOversightHost();
	const machine = teamFileMachine(["openrouter   example-model"]);
	const model = greedyModel();
	const storeFile = join(dir, "store.sqlite");
	const notifications = await fakeNotifier(storeFile);
	const host = await startOversightHost({ storeFile, model: SCRIPTED_MODEL, models: model.models, route: machine.fake.route, ports: machine.port, notifier: notifications.notifier, secrets: machine.secrets });
	harnesses.push(host.harness);
	const full = host as unknown as import("./oversight_host.ts").OversightHost;
	const confirm = async (text: string, hash: string) => full.startConfirmedJob(await full.teamCards.confirm(text, hash));
	// What the host gives the route at each start: the task and the secret names of the launch.
	const launches: { task: string; secrets: string[] | undefined }[] = [];
	const start = machine.fake.route.start.bind(machine.fake.route);
	machine.fake.route.start = (task, options) => {
		launches.push({ task, secrets: (options as { secrets?: string[] } | undefined)?.secrets });
		return start(task, options);
	};
	return { host, full, machine, model, confirm, launches };
}

describe("the confirm of a team file card", () => {
	it("starts one job with the model of the card, and a second confirm of the same card starts nothing", async () => {
		const o = await openHost();
		const card = await o.full.teamCards.card(FILE);
		expect(card).toMatchObject({ secrets: ["API_TOKEN"], model: "openrouter/example-model", modelFrom: "team file" });
		expect(o.machine.fake.started).toEqual([]);
		const [first, second] = await Promise.allSettled([o.confirm(FILE, card.hash), o.confirm(FILE, card.hash)]);
		expect([first.status, second.status]).toEqual(["fulfilled", "rejected"]);
		expect(o.machine.fake.started).toEqual(["Fix the failing test."]);
		expect(o.machine.fake.startOptions.map((options) => options.model)).toEqual(["openrouter/example-model"]);
	});

	it("starts nothing for a text that no longer matches the hash of its card", async () => {
		const o = await openHost();
		const card = await o.full.teamCards.card(FILE);
		await expect(o.confirm(FILE.replace("test.", "test and merge it."), card.hash)).rejects.toThrow(/hash/);
		await expect(o.confirm(FILE, "0".repeat(64))).rejects.toThrow(/hash/);
		expect(o.machine.fake.started).toEqual([]);
	});

	it("gives the launch the repo and exactly the secret names of the card", async () => {
		const o = await openHost();
		const file = FILE.replace("secrets:", "repo: acme/app\nsecrets:");
		await o.confirm(file, (await o.full.teamCards.card(file)).hash);
		expect(o.launches).toEqual([{ task: "repo:acme/app\n\nFix the failing test.", secrets: ["API_TOKEN"] }]);
	});

	it("refuses by name a secret that the vault does not hold, and starts nothing", async () => {
		const o = await openHost();
		const run = o.machine.port.run.bind(o.machine.port);
		o.machine.port.run = async (argv, options) => (argv[0] === "cat" && argv.at(-1)?.endsWith("/GONE_TOKEN") ? { exitCode: 1, stdout: "", stderr: "No such file" } : run(argv, options));
		const file = FILE.replace("[API_TOKEN]", "[API_TOKEN, GONE_TOKEN]");
		await expect(o.confirm(file, (await o.full.teamCards.card(file)).hash)).rejects.toThrow("The vault holds no secret GONE_TOKEN");
		expect(o.machine.fake.started).toEqual([]);
		expect(o.full.teamLeads()).toEqual([]);
	});

	it("gives the orchestrator a message that grants no secret to a later start", async () => {
		const o = await openHost();
		const { childId } = await o.confirm(FILE, (await o.full.teamCards.card(FILE)).hash);
		await vi.waitFor(() => expect(o.model.results).toHaveLength(1), { timeout: 5_000 });
		const inputs = await textsOf(o.host.harness, o.host.orchestratorId, "user");
		expect(inputs.filter((input) => input.includes(childId))).toHaveLength(1);
		expect(o.machine.fake.started).toEqual(["Fix the failing test."]);
		expect(o.model.results[0]).toContain("The engineer did not start this turn, so a new team lead gets no secret:API_TOKEN.");
	});
});
