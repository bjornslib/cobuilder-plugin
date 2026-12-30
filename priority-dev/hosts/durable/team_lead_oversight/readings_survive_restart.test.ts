import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { authorizationRecordsOf } from "../test_support/authorization_records.ts";
import { webPageState } from "../engineer_channels/web_page_state.ts";
import { submitText } from "../orchestrator_board/board_scene.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeRoute, loadStartOversightHost, STEERABLE_READ_OUTPUT } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { messageText, SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { loadCreateRedactor, TOKEN, TOKEN_NAME, VAULT_DIR, VAULT_FILES } from "../test_support/secret_sharing_modules.ts";
import { CHILD_ID, CONTINUE_TEXT, messageLine, sessionTextAt, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import { context } from "../test_support/transcript_reader.ts";
import type { OversightEvent } from "./oversight_host.ts";

// Slice 20 of priority-dev-board: a restarted host keeps each lead's newest Reading. A host restart is a new host on the same store.

const TIMEOUT = 90_000;
const STEER = "STEER ";
const RESTART = "RESTART ";

/** An orchestrator that calls `steer_team_lead` for "STEER <args>" and `restart_team_lead` for "RESTART <childId>". */
function commandModels() {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const router: FauxResponseFactory = async ({ messages }) => {
		const last = [...messages].reverse().find((message) => message.role !== "system");
		const text = messageText(last);
		if (last?.role === "user" && text.startsWith(STEER)) return fauxAssistantMessage(fauxToolCall("steer_team_lead", JSON.parse(text.slice(STEER.length))), { stopReason: "toolUse" });
		if (last?.role === "user" && text.startsWith(RESTART)) return fauxAssistantMessage(fauxToolCall("restart_team_lead", { childId: text.slice(RESTART.length) }), { stopReason: "toolUse" });
		return fauxAssistantMessage(fauxText("Heard"));
	};
	faux.setResponses(Array.from({ length: 100 }, () => router));
	return models;
}

type Machine = { stop: { leaf: string; hang: boolean; held: boolean }; port: ProcessPort };

/** The second machine. The team lead printed the secret at its stop: it is in the digest and in the last response. `leaf` names the next stop, and `hang` holds the next read for ever. */
function machine(): Machine {
	const stop = { leaf: "m5", hang: false, held: false };
	const files = { ...VAULT_FILES, [TEAM_LEAD_FILE]: sessionTextAt([messageLine("m5", "m4", "assistant", [{ type: "text", text: `Deploy printed ${TOKEN}.` }])]) };
	const port: ProcessPort = {
		async run(argv, options) {
			if (argv.includes("read") && stop.hang) {
				stop.held = true;
				return new Promise(() => {});
			}
			const output = { ...STEERABLE_READ_OUTPUT, leaf_id: stop.leaf, digest: { ran: `The agent printed ${TOKEN} at ${stop.leaf}.`, result: "Done.", open_items: [], decisions: [] } };
			return fakeProcessPort(files, output).port.run(argv, options);
		},
	};
	return { stop, port };
}

async function startRun(store: string, second: Machine) {
	const fake = fakeRoute();
	const hashes: string[] = [];
	const startOversightHost = await loadStartOversightHost();
	const host = await startOversightHost({
		storeFile: store,
		model: SCRIPTED_MODEL,
		models: commandModels(),
		route: fake.route,
		ports: second.port,
		notifier: (await fakeNotifier(store)).notifier,
		secrets: { vaultDir: VAULT_DIR, redactor: (await loadCreateRedactor())({ env: {} }) },
		observe: (event: OversightEvent) => void (event.kind === "stop_read" && hashes.push(event.reading.readingHash)),
	} as Parameters<typeof startOversightHost>[0]);
	let closed = false;
	const close = async () => {
		if (!closed) await host.harness.close(context);
		closed = true;
	};
	onTestFinished(close);
	const command = async (content: string, toolName: string) => {
		const view = await submitText(host.harness, host.orchestratorId, content);
		const result = view.messages.filter((message) => message.role === "toolResult" && message.toolName === toolName).at(-1);
		if (result?.role !== "toolResult") throw new Error(`No ${toolName} result`);
		return messageText(result);
	};
	// `teamLeads` and `steering` are on the real host, not in the pinned test type.
	const full = host as typeof host & Parameters<typeof webPageState>[0];
	return {
		host: full,
		fake,
		hashes,
		close,
		restart: () => command(RESTART + CHILD_ID, "restart_team_lead"),
		/** The continue step of the Reading, sent unchanged. */
		steer: () => command(STEER + JSON.stringify({ childId: CHILD_ID, text: CONTINUE_TEXT }), "steer_team_lead"),
		restored: () => full.steering.state().newestReadings[CHILD_ID],
	};
}

const newStore = () => join(mkdtempSync(join(tmpdir(), "readings-")), "store.sqlite");

/** A first host run that starts one team lead, reads one stop for each leaf, and ends. */
async function firstRun(store: string, second: Machine, leaves: string[]) {
	const run = await startRun(store, second);
	await run.host.startTeamLead(`Deploy with secret:${TOKEN_NAME}`);
	for (const leaf of leaves) {
		second.stop.leaf = leaf;
		await run.fake.stop(leaf);
	}
	await run.close();
	return run.hashes;
}

describe("the newest Reading of a team lead after a host restart", () => {
	it("says that a steer is its proposed continue step", { timeout: TIMEOUT }, async () => {
		const store = newStore();
		const second = machine();
		await firstRun(store, second, ["m4", "m5"]);

		const run = await startRun(store, second);
		await run.restart();
		expect(await run.steer()).toContain("Steer outcome: sent");
		expect(run.fake.steered).toEqual([{ childId: CHILD_ID, text: CONTINUE_TEXT }]);
		expect(authorizationRecordsOf(store)).toEqual([expect.objectContaining({ followsD1: true, ruleId: "steer-d1-continue" })]);
	});

	it("is stored with no secret value", { timeout: TIMEOUT }, async () => {
		const store = newStore();
		const second = machine();
		await firstRun(store, second, ["m5"]);

		const run = await startRun(store, second);
		const restored = JSON.stringify(run.restored() ?? null);
		expect(restored).toContain(`[secret:${TOKEN_NAME}]`);
		expect(restored).not.toContain(TOKEN);
		await run.close();
		for (const name of readdirSync(dirname(store))) expect(readFileSync(join(dirname(store), name), "latin1"), name).not.toContain(TOKEN);
	});

	it("gives the page the status done for a lead whose last stop read done", { timeout: TIMEOUT }, async () => {
		const store = newStore();
		const second = machine();
		await firstRun(store, second, ["m5"]);

		const run = await startRun(store, second);
		// Openrig slice 26: a route that knows no activity gives unknown, so the route says that the adopted lead is not live.
		run.fake.says(CHILD_ID, { live: false, busy: false });
		expect((await webPageState(run.host, store)).teamLeads.map((lead) => lead.status)).toEqual(["done"]);
	});

	it("is absent for a lead whose host ended while it read a stop", { timeout: TIMEOUT }, async () => {
		const store = newStore();
		const second = machine();
		const [earlier] = await firstRun(store, second, ["m5"]);

		const reading = await startRun(store, second);
		expect(reading.restored()?.readingHash, "the earlier stop is restored").toBe(earlier);
		second.stop.hang = true;
		void reading.fake.stop("m6").catch(() => {});
		await vi.waitFor(() => expect(second.stop.held).toBe(true), 10_000);
		await reading.close();

		second.stop.hang = false;
		const run = await startRun(store, second);
		await run.restart();
		expect(run.restored()).toBeUndefined();
		expect(await run.steer()).toContain("Steer outcome: sent");
		expect(authorizationRecordsOf(store)).toEqual([expect.objectContaining({ followsD1: false, ruleId: "orchestrator-reply" })]);
	});
});
