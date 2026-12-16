import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import type * as PiEnv from "@earendil-works/pi-env";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeEnv, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { messageText } from "../test_support/scripted_model.ts";
import { seenStop } from "../test_support/steering_model.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import { expectSoon } from "../test_support/telegram_delivery_modules.ts";
import { loadCreateRedactor, loadTeamLeadArgv, OTHER_NAME, OTHER_VALUE, type OpenedSecretHost, openSecretHost, type Redactor, TOKEN, TOKEN_NAME, VAULT_DIR, vaultFile } from "../test_support/secret_sharing_modules.ts";

// Slice 24, Secrets by name. Live-run finding of 2026-12-17: the engineer's goal said `secret:DEMO_SECRET`, the orchestrator model rewrote the task for
// start_team_lead without that token, and the team lead started with no secret. The secret names of a start are the names in the task, and the names in the
// engineer input that the orchestrator is answering in that turn. The tests run offline: the real route with a fake `openProcess`, a fake machine with a
// vault, a scripted orchestrator model that leaves the token out of its task, and the real oversight host.
vi.mock("@earendil-works/pi-env", async (importOriginal) => {
	const actual = await importOriginal<typeof PiEnv>();
	const { fakeOpenProcess } = await import("../../../probes/remote_coding/test_support/fake_open_process.ts");
	return { ...actual, openProcess: fakeOpenProcess };
});

const SCENE = { timeout: 40_000 };
const SESSION_DIR = "/tmp/priority-dev/sessions";
const LAUNCH = { vaultDir: VAULT_DIR, modelKeyEnv: ["OPENROUTER_API_KEY"], envFile: "/home/lightning/priority-dev-vision/.env", piPath: "/home/lightning/priority-dev-vision/pi-cli/node_modules/.bin/pi", piArgs: ["--provider", "openrouter", "--model", "some/model"] };

/**
 * An offline orchestrator model. `plan(input, index)` gets the text of each engineer input (not a stop, not a tool result) in order, and gives the task for one
 * start_team_lead call, or undefined to answer in text. A tool result gets "Tool result: <text>", and a stop gets "Stop noted".
 */
function turnModel(plan: (input: string, index: number) => string | undefined) {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const inputs: string[] = [];
	const router: FauxResponseFactory = async (context) => {
		const last = [...context.messages].reverse().find((message) => message.role !== "system");
		const text = messageText(last);
		if (last?.role === "toolResult") return fauxAssistantMessage(fauxText(`Tool result: ${text}`));
		if (seenStop(text) !== undefined) return fauxAssistantMessage(fauxText("Stop noted"));
		const task = plan(text, inputs.length);
		inputs.push(text);
		return task === undefined ? fauxAssistantMessage(fauxText("Noted")) : fauxAssistantMessage(fauxToolCall("start_team_lead", { task }), { stopReason: "toolUse" });
	};
	faux.setResponses(Array.from({ length: 60 }, () => router));
	return { models, inputs };
}

let dir: string;
let redactor: Redactor;
const hosts: OpenedSecretHost[] = [];

beforeEach(async () => {
	resetOpened();
	dir = await mkdtemp(join(tmpdir(), "secret-names-of-turn-"));
	redactor = (await loadCreateRedactor())({ env: {}, keyNames: [] });
});

afterEach(async () => {
	for (const host of hosts.splice(0)) await host.close();
	await rm(dir, { recursive: true, force: true });
});

/** A host with the real route R2a (a `launch` setting, a fake `openProcess`) and a model that starts one team lead per input with the task that `plan` gives. */
async function open(plan: (input: string, index: number) => string | undefined) {
	const createRpcTeamLeadRoute = await loadCreateRpcTeamLeadRoute();
	const { env } = fakeEnv("/work/box");
	const route = createRpcTeamLeadRoute({ env, sessionDir: SESSION_DIR, leafId: async () => "leaf-1", launch: LAUNCH } as Parameters<typeof createRpcTeamLeadRoute>[0]);
	const model = turnModel(plan);
	const o = await openSecretHost({ storeFile: join(dir, "store.sqlite"), redactor, onStop: () => "Noted.", models: model.models, route });
	hosts.push(o);
	return { o, model };
}

// The host also reads the whole vault when it starts (secret_vault_at_start.test.ts), so the reads here are the ones after that.
const vaultReads = (o: OpenedSecretHost) => o.portCalls.slice(o.startCalls).filter((call) => call.argv[0] === "cat" && (call.argv[1] ?? "").includes("/vault/")).map((call) => call.argv[1]);

const firstResult = (o: OpenedSecretHost) =>
	expectSoon(
		() => o.toolResults(),
		(results) => results.length >= 1,
		"the orchestrator got the result of start_team_lead",
	).then((results) => results[0] as string);

/** The argv that the route gave the newest team lead, and the argv that teamLeadArgv gives that team lead for `names`. */
async function launched(o: OpenedSecretHost, index: number, names: string[]) {
	const teamLeadArgv = await loadTeamLeadArgv();
	const lead = o.host.teamLeads()[index];
	if (lead === undefined) throw new Error(`The host started no team lead ${index}`);
	const sessionFile = `${SESSION_DIR}/${lead.childId}.jsonl`;
	return { argv: opened.calls[index]?.options.argv, expected: teamLeadArgv({ ...LAUNCH, names, sessionFile }) };
}

describe("the secret names of a start", SCENE, () => {
	it("holds the names of the web goal when the task of the model leaves the token out", async () => {
		const { o } = await open(() => "Deploy the site and show that it answers.");
		await o.webGoal(`Deploy the site with secret:${TOKEN_NAME} and show that it answers.`);
		expect(await firstResult(o)).toContain("started: team-lead-");
		const { argv, expected } = await launched(o, 0, [TOKEN_NAME]);
		expect(argv).toEqual(expected);
		expect(vaultReads(o)).toEqual([vaultFile(TOKEN_NAME)]);
		expect(redactor.redact(`the token is ${TOKEN}`)).toBe(`the token is [secret:${TOKEN_NAME}]`);
	});

	it("holds the names of a Telegram goal when the task of the model leaves the token out", async () => {
		const { o } = await open(() => "Deploy the site and show that it answers.");
		await o.telegramGoal(`Deploy the site with secret:${TOKEN_NAME} and show that it answers.`);
		const { argv, expected } = await launched(o, 0, [TOKEN_NAME]);
		expect(argv).toEqual(expected);
		expect(redactor.redact(`the token is ${TOKEN}`)).toBe(`the token is [secret:${TOKEN_NAME}]`);
	});

	it("keeps the names of the task and adds the names of the input, each name once", async () => {
		const { o } = await open(() => `Deploy with secret:${OTHER_NAME} and secret:${TOKEN_NAME}.`);
		await o.webGoal(`Deploy with secret:${TOKEN_NAME}.`);
		await firstResult(o);
		const { argv, expected } = await launched(o, 0, [OTHER_NAME, TOKEN_NAME]);
		const { expected: reversed } = await launched(o, 0, [TOKEN_NAME, OTHER_NAME]);
		expect([expected, reversed]).toContainEqual(argv);
		expect([...vaultReads(o)].sort()).toEqual([vaultFile(TOKEN_NAME), vaultFile(OTHER_NAME)].sort());
		expect(redactor.redact(`${TOKEN} ${OTHER_VALUE}`)).toBe(`[secret:${TOKEN_NAME}] [secret:${OTHER_NAME}]`);
	});

	it("adds the name of the input to the name of the task that is not in the input", async () => {
		const { o } = await open(() => `Deploy with secret:${OTHER_NAME}.`);
		await o.webGoal(`Deploy with secret:${TOKEN_NAME}.`);
		await firstResult(o);
		const { argv, expected } = await launched(o, 0, [OTHER_NAME, TOKEN_NAME]);
		const { expected: reversed } = await launched(o, 0, [TOKEN_NAME, OTHER_NAME]);
		expect([expected, reversed]).toContainEqual(argv);
	});

	it("fails the start with a result that names a secret that only the input names and the vault does not hold, and starts no process", async () => {
		const { o } = await open(() => "Deploy the site.");
		await o.webGoal("Deploy the site with secret:NOT_IN_THE_VAULT.");
		const result = await firstResult(o);
		expect(result).toContain("started: none");
		expect(result).toContain("NOT_IN_THE_VAULT");
		expect(opened.calls).toEqual([]);
		expect(o.host.teamLeads()).toEqual([]);
	});

	it("uses no name of an older input that the orchestrator already answered", async () => {
		const { o, model } = await open((input) => (input.includes(`secret:${TOKEN_NAME}`) ? undefined : "Deploy the site."));
		await o.webGoal(`Think about secret:${TOKEN_NAME} first, and start nothing yet.`, "g1");
		await expectSoon(
			async () => model.inputs,
			(inputs) => inputs.length >= 1,
			"the orchestrator answered the first input",
		);
		await o.webGoal("Now deploy the site.", "g2");
		await firstResult(o);
		const { argv, expected } = await launched(o, 0, []);
		expect(argv).toEqual(expected);
		expect(vaultReads(o)).toEqual([]);
	});

	it("uses the names of the newest input when the model starts the team lead in the turn of that input", async () => {
		const { o, model } = await open((input) => (input.includes("Now deploy") ? "Deploy the site." : undefined));
		await o.webGoal("Plan the deploy first.", "g1");
		await expectSoon(
			async () => model.inputs,
			(inputs) => inputs.length >= 1,
			"the orchestrator answered the first input",
		);
		await o.webGoal(`Now deploy the site with secret:${TOKEN_NAME}.`, "g2");
		await firstResult(o);
		const { argv, expected } = await launched(o, 0, [TOKEN_NAME]);
		expect(argv).toEqual(expected);
	});

	it("puts no vault value in the argv, the store, or the log", async () => {
		const { o } = await open(() => "Deploy the site.");
		await o.webGoal(`Deploy the site with secret:${TOKEN_NAME}.`);
		await firstResult(o);
		expect((opened.calls[0]?.options.argv ?? []).join("\n")).not.toContain(TOKEN);
		expect(await o.storeBytes()).not.toContain(TOKEN);
		expect(o.logged.join("\n")).not.toContain(TOKEN);
	});
});
