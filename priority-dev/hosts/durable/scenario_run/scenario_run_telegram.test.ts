import { rm } from "node:fs/promises";
import { dirname } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { type FakeGateway, type FakeRun, entryAt, fakeGateway, loadRunScenario, type Scripted, scriptedPorts } from "../test_support/scenario_modules.ts";
import { type FakeTelegram, loadStartFakeTelegram, type StartFakeTelegram } from "../test_support/telegram_scenario_modules.ts";
import type { RunPorts } from "./scenario_ports.ts";
import type { Scenario, ScenarioResult } from "./scenario_types.ts";

// Slice 31, E11: a telegram scenario starts a fake Telegram Bot API before the host. It gives the host the fake's URL and the scenario user, delivers the goal
// as an update of the fake and not as an answer to the gateway, and reads the messages that the fake sent into the run. The fake stops on every path.
// The host is scripted: on its first poll it reads the updates of the fake, and it sends its replies through the fake's sendMessage.

const PORT = 62710;
const JOBS_ROOT = "/tmp/scenario-jobs-telegram-test";
const GOAL = "Start one team lead with this task: write hello.py that prints hello.";
const SECRET = "sk-live-VALUE-1234567890";
const BOT_TOKEN = "scenario-bot-token";
const CHAT_ID = 4242;

const SCENARIO: Scenario = {
	name: "telegram-job",
	channel: "telegram",
	goal: GOAL,
	secrets: ["API_KEY"],
	expect: [{ telegramSent: "hello" }],
	maxCostUsd: 1,
	maxMinutes: 15,
	idleSeconds: 10,
};

/** An orchestrator that started a team lead, and a team lead that has been quiet since its first message. */
function teamRun(): FakeRun {
	return {
		conversations: [
			{
				id: "orch-1",
				kind: "orchestrator",
				title: "Orchestrator",
				entries: [entryAt(1, "input", GOAL, { role: "user" }), entryAt(2, "tool-call", "{}", { role: "assistant", tool: "start_team_lead" })],
			},
			{ id: "tl-7", kind: "team-lead", title: "hello", entries: [entryAt(1, "assistant", "Printed hello.", { role: "assistant" })] },
		],
		attention: [],
	};
}

const gateways: FakeGateway[] = [];
const stores: string[] = [];

afterEach(async () => {
	for (const gateway of gateways.splice(0)) await gateway.close();
	for (const store of stores.splice(0)) await rm(dirname(store), { recursive: true, force: true });
});

/** How often the fake started and stopped, and the order in which the fake and the host started. */
type Counts = { starts: number; stops: number; fake?: FakeTelegram; order: string[] };

/** A factory of the fake that counts its starts and stops, and keeps the fake that it started. */
function countingFake(counts: Counts, start: StartFakeTelegram): () => Promise<FakeTelegram> {
	return async () => {
		counts.starts += 1;
		counts.order.push("fake");
		const fake = await start();
		counts.fake = fake;
		return {
			baseUrl: fake.baseUrl,
			push: (text) => fake.push(text),
			sent: () => fake.sent(),
			stop: async () => {
				counts.stops += 1;
				await fake.stop();
			},
		};
	};
}

async function bot(baseUrl: string, method: string, body: object): Promise<{ result: unknown }> {
	const res = await fetch(`${baseUrl}/bot${BOT_TOKEN}/${method}`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(body),
	});
	return (await res.json()) as { result: unknown };
}

/** The scripted host of a telegram run. Its start is recorded in `counts.order`. On its first poll it reads the updates of the fake into `seen`, and it sends each reply to the chat. */
function telegramHost(scripted: Scripted, counts: Counts, replies: string[], seen: string[]): RunPorts {
	let polled = false;
	return {
		...scripted.ports,
		startHost: async (start) => {
			counts.order.push("host");
			return scripted.ports.startHost(start);
		},
		sleep: async (ms) => {
			await scripted.ports.sleep(ms);
			if (polled) return;
			polled = true;
			const baseUrl = scripted.calls.starts[0]?.telegram?.baseUrl ?? "";
			const updates = (await bot(baseUrl, "getUpdates", { timeout: 0 })).result as { message: { text: string } }[];
			seen.push(...updates.map((update) => update.message.text));
			for (const text of replies) await bot(baseUrl, "sendMessage", { chat_id: CHAT_ID, text });
		},
	};
}

type TelegramOnce = { result: ScenarioResult; gateway: FakeGateway; scripted: Scripted; seen: string[]; counts: Counts };

/** One telegram run of `s`. The gateway serves `run`, and the scripted host sends `replies` to the chat. */
async function runTelegram(s: Scenario, o: { run?: FakeRun; replies?: string[]; startError?: Error } = {}): Promise<TelegramOnce> {
	const gateway = await fakeGateway(o.run ?? teamRun());
	gateways.push(gateway);
	const counts: Counts = { starts: 0, stops: 0, order: [] };
	const scripted = scriptedPorts({ url: gateway.url, vault: { API_KEY: SECRET }, costs: [0.2], startError: o.startError });
	const seen: string[] = [];
	const runScenario = await loadRunScenario();
	const startFakeTelegram = await loadStartFakeTelegram();
	const ports = telegramHost(scripted, counts, o.replies ?? ["hello from the job"], seen);
	const result = await runScenario(s, { jobsRoot: JOBS_ROOT, port: PORT, ports, fakeTelegram: countingFake(counts, startFakeTelegram) });
	for (const call of scripted.calls.starts) stores.push(call.storeFile);
	return { result, gateway, scripted, seen, counts };
}

describe("runScenario on the telegram channel, a run that is done", () => {
	it("starts the fake before the host, and gives the host the fake's URL and the scenario user", async () => {
		const { scripted, counts } = await runTelegram(SCENARIO);
		expect(counts.order).toEqual(["fake", "host"]);
		expect(scripted.calls.starts[0]?.telegram).toEqual({ baseUrl: counts.fake?.baseUrl, userId: 4242, username: "scenario_user" });
	});

	it("delivers the goal and one secret line as an update of the fake, and posts no answer to the gateway", async () => {
		const { gateway, seen } = await runTelegram(SCENARIO);
		expect(seen).toEqual([`${GOAL}\nsecret:API_KEY`]);
		expect(gateway.posted).toHaveLength(0);
	});

	it("shows a message that the host sent through the fake in the run, so the telegramSent check passes", async () => {
		const { result } = await runTelegram(SCENARIO);
		expect(result.stopped).toBe("done");
		expect(result.checks[0]?.ok).toBe(true);
		expect(result.passed).toBe(true);
	});

	it("stops the fake once the run is done", async () => {
		const { counts } = await runTelegram(SCENARIO);
		expect(counts.stops).toBe(1);
	});
});

describe("runScenario on the telegram channel, a run that stops", () => {
	it("fails the telegramSent check when no message matches, and the detail names the pattern", async () => {
		const { result } = await runTelegram(SCENARIO, { replies: ["Still thinking about it."] });
		expect(result.passed).toBe(false);
		expect(result.checks[0]?.ok).toBe(false);
		expect(result.checks[0]?.detail).toContain("hello");
	});

	it("stops the fake at the time limit, and posts no answer", async () => {
		const run = teamRun();
		run.conversations = run.conversations.slice(0, 1);
		const { result, counts, gateway } = await runTelegram({ ...SCENARIO, maxMinutes: 1 }, { run });
		expect(result.stopped).toBe("timeout");
		expect(counts.stops).toBe(1);
		expect(gateway.posted).toHaveLength(0);
	});

	it("stops the fake when the host does not start, and the result gives the error", async () => {
		const { result, counts } = await runTelegram(SCENARIO, { startError: new Error("port 62710 is in use") });
		expect(result.stopped).toBe("failed");
		expect(result.error).toContain("port 62710 is in use");
		expect(counts.starts).toBe(1);
		expect(counts.stops).toBe(1);
	});
});
