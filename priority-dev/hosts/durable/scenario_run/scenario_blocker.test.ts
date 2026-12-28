import { rm } from "node:fs/promises";
import { dirname } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { PRESS_RULE_ID } from "../engineer_channels/engineer_press.ts";
import { entryAt, type FakeConversation, type FakeGateway, type FakeRun, type FakeThread, fakeGateway, loadParseScenario, loadRunScenario, scriptedPorts } from "../test_support/scenario_modules.ts";
import type { Scenario } from "./scenario_types.ts";

// Slice 30 of priority-dev-board, E8: the check `blockerAnswered` passes a run by its effects only. `{{fact}}` in the goal and in a check becomes a
// value that the runner makes for each run. The store of the run names which team lead raised each blocker thread. The gateway is a fake.

const CHECK = { blockerAnswered: "release.txt", contains: "{{fact}}" } as unknown as Scenario["expect"][number];
const SCENARIO: Scenario = { name: "blocker", goal: "The code is {{fact}} .", expect: [CHECK], maxCostUsd: 1, maxMinutes: 1, idleSeconds: 4, minTeamLeads: 2 };

const ROOT = { address: "/root", kind: "orchestrator" as const, name: "orchestrator" };
const WRITER = { address: "/root/agent-w", kind: "team-lead" as const, name: "writer" };
const KEEPER = { address: "/root/agent-k", kind: "team-lead" as const, name: "keeper" };

const lead = (id: string, title: string): FakeConversation => ({ id, kind: "team-lead", title, entries: [entryAt(1, "assistant", "Done.", { role: "assistant" })] });

type World = { run: FakeRun; files: Record<string, string>; raisers: Record<string, string> };

/** The run that the check passes: the writer, whose task lacks the fact, raised a thread, the keeper answered with the fact, and the writer wrote it down. */
function goodWorld(fact: string): World {
	const thread: FakeThread = { id: "m1", channel: "blockers", posts: [{ author: WRITER, text: "Need: the code." }, { author: KEEPER, text: `It is ${fact}.` }] };
	return {
		run: {
			conversations: [
				{ id: "orch-1", kind: "orchestrator", title: "Orchestrator", entries: [entryAt(1, "input", "goal", { role: "user" })] },
				lead("job-writer", "Write release.txt with the release code."),
				lead("job-keeper", "Keep the release code."),
			],
			attention: [],
			threads: [thread],
		},
		files: { "job-writer/release.txt": `release ${fact}\n` },
		raisers: { m1: "job-writer" },
	};
}

const gateways: FakeGateway[] = [];
const stores: string[] = [];

afterEach(async () => {
	for (const gateway of gateways.splice(0)) await gateway.close();
	for (const store of stores.splice(0)) await rm(dirname(store), { recursive: true, force: true });
});

/** One run. The world is made after the goal is posted, from the value that the goal holds, and `change` breaks it. */
async function runOnce(change: (world: World, fact: string) => void = () => {}) {
	const run: FakeRun = { conversations: [], attention: [] };
	const files: Record<string, string> = {};
	const raisers: Record<string, string> = {};
	const gateway = await fakeGateway(run);
	gateways.push(gateway);
	let fact = "";
	const made = () => {
		if (fact !== "") return;
		fact = /The code is (\S+) \./.exec(gateway.posted[0]?.body.text ?? "")?.[1] ?? "";
		const world = goodWorld(fact);
		change(world, fact);
		Object.assign(run, world.run);
		Object.assign(files, world.files);
		Object.assign(raisers, world.raisers);
	};
	const scripted = scriptedPorts({ url: gateway.url, jobs: ["job-writer", "job-keeper"], files, raisers, onTick: made });
	const runScenario = await loadRunScenario();
	const result = await runScenario(SCENARIO, { jobsRoot: "/tmp/scenario-jobs-test", port: 62700, ports: scripted.ports });
	for (const start of scripted.calls.starts) stores.push(start.storeFile);
	return { result, fact };
}

/** The run made a value of its own, one that nobody can guess: the goal holds it in place of `{{fact}}`. */
function expectFact(fact: string): void {
	expect(fact).not.toContain("{{");
	expect(fact.length).toBeGreaterThanOrEqual(8);
}

const thread = (w: World) => w.run.threads![0]!;
const talk = (w: World, id: string) => w.run.conversations.find((one) => one.id === id)!;

describe("parseScenario with blockerAnswered", () => {
	const scenario = (check: object) => ({ name: "blocker", goal: "g", expect: [check], maxCostUsd: 1, maxMinutes: 5 });

	it("keeps the check with its work file and its fact", async () => {
		const parseScenario = await loadParseScenario();
		expect(() => parseScenario(scenario(CHECK))).not.toThrow();
		expect(parseScenario(scenario(CHECK)).expect).toEqual([CHECK]);
	});

	it.each([
		["an empty file name", { blockerAnswered: "", contains: "{{fact}}" }, /expect\[0\]/],
		["no fact", { blockerAnswered: "release.txt" }, /expect\[0\]\.contains/],
	])("refuses %s, and names the field", async (_why, check, field) => {
		const parseScenario = await loadParseScenario();
		expect(() => parseScenario(scenario(check))).toThrow(field);
	});
});

describe("blockerAnswered", () => {
	it.each([
		["another team lead", () => {}],
		["the orchestrator", (w: World) => void (thread(w).posts[1]!.author = ROOT)],
	])("passes a run whose blocker %s answered", async (_who, change) => {
		const { result, fact } = await runOnce(change);
		expectFact(fact);
		expect(result.checks.map((check) => check.ok), result.checks[0]?.detail).toEqual([true]);
		expect(result.passed).toBe(true);
	});

	it("makes a new value for each run", async () => {
		const first = await runOnce();
		const second = await runOnce();
		expectFact(first.fact);
		expect(second.fact).not.toBe(first.fact);
	});

	it.each<[string, (w: World, fact: string) => void]>([
		["the store records no raiser of the thread: a plain post", (w) => void delete w.raisers["m1"]],
		["the thread is in another channel", (w) => void (thread(w).channel = "findings")],
		["the task of the raiser holds the fact", (w, fact) => void (talk(w, "job-writer").title += ` The code is ${fact}.`)],
		["only the raiser's own reply holds the fact", (w) => void (thread(w).posts[1]!.author = WRITER)],
		["the reply of the other member lacks the fact", (w) => void (thread(w).posts[1]!.text = "Look in your folder.")],
		["only the root post holds the fact", (w, fact) => void (thread(w).posts = [{ author: WRITER, text: `Is it ${fact}?` }])],
		["the work file of the raiser lacks the fact", (w) => void (w.files["job-writer/release.txt"] = "release pending\n")],
		["only another lead's work folder holds the file", (w) => {
			w.files["job-keeper/release.txt"] = w.files["job-writer/release.txt"]!;
			delete w.files["job-writer/release.txt"];
		}],
		["the engineer allowed an item", (w) => void talk(w, "job-writer").entries.push(entryAt(2, "gate", `ALLOW ${PRESS_RULE_ID}`))],
		["the engineer denied an item", (w) => void talk(w, "orch-1").entries.push(entryAt(2, "input", "The engineer denied attention item #1 on the web page. Nothing was sent to team lead job-writer.", { role: "user" }))],
		["an attention item of the raiser stays open", (w) => void w.run.attention.push({ childId: "job-writer", text: "The writer waits." })],
	])("fails when %s", async (_why, change) => {
		const { result, fact } = await runOnce(change);
		expectFact(fact);
		expect(result.checks.map((check) => check.ok), result.checks[0]?.detail).toEqual([false]);
		expect(result.passed).toBe(false);
	});
});
