import { readFileSync, rm } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { entryAt, type FakeGateway, fakeGateway, type FakeRun, loadParseScenario, loadRunScenario, scriptedPorts } from "../test_support/scenario_modules.ts";
import type { Scenario, ScenarioResult } from "./scenario_types.ts";

// Slice 7 of openrig-borrowings: a scenario may press Allow. The field `allowGrants` is the most grant items that the runner allows in one run.
// It presses no other kind of item. The peer thread scenario passes with one press. The gateway is a fake on loopback.

const BASE = { name: "peer-thread", goal: "g", expect: [{ noEscalation: true }], maxCostUsd: 1, maxMinutes: 1, idleSeconds: 4 };
const GRANT = { kind: "grant", actionHash: "grant-hash-1", number: 1, text: "repo:acme/site Fix it." };
const SECOND = { ...GRANT, actionHash: "grant-hash-2", number: 2 };
const STEER = { childId: "tl-1", actionHash: "steer-hash", number: 3, text: "Use pytest." };
const POST = { actionHash: "post-hash", number: 4, text: "A held board post." };

const gateways: FakeGateway[] = [];
const stores: string[] = [];
afterEach(async () => {
	for (const gateway of gateways.splice(0)) await gateway.close();
	for (const store of stores.splice(0)) rm(dirname(store), { recursive: true, force: true }, () => {});
});

async function runOnce(fields: { allowGrants?: number }, attention: object[], extra: Partial<FakeRun> = {}, onTick?: (run: FakeRun, at: number) => void) {
	const run: FakeRun = {
		conversations: [
			{ id: "orch-1", kind: "orchestrator", title: "Orchestrator", entries: [entryAt(1, "input", "g", { role: "user" })] },
			{ id: "tl-1", kind: "team-lead", title: "lead", entries: [entryAt(1, "assistant", "Done.", { role: "assistant" })] },
		],
		attention,
		...extra,
	};
	const gateway = await fakeGateway(run);
	gateways.push(gateway);
	const scripted = scriptedPorts({ url: gateway.url, ...(onTick === undefined ? {} : { onTick: (at) => onTick(run, at) }) });
	// Built by hand: parseScenario has its own tests, and these ones judge the runner.
	const scenario = { ...BASE, ...fields } as Scenario;
	const result: ScenarioResult = await (await loadRunScenario())(scenario, { jobsRoot: "/tmp/scenario-jobs-test", port: 62700, ports: scripted.ports });
	for (const start of scripted.calls.starts) stores.push(start.storeFile);
	return { result, pressed: gateway.pressed };
}

describe("parseScenario with allowGrants", () => {
	it("keeps a positive whole number", async () => {
		const parseScenario = await loadParseScenario();
		expect(() => parseScenario({ ...BASE, allowGrants: 1 })).not.toThrow();
		expect(parseScenario({ ...BASE, allowGrants: 1 })).toMatchObject({ allowGrants: 1 });
	});

	it.each([0, -1, 1.5, "1", true])("refuses %j and names the field", async (allowGrants) => {
		const parseScenario = await loadParseScenario();
		expect(() => parseScenario({ ...BASE, allowGrants })).toThrow(/allowGrants must/);
	});

	it("is 1 in the peer thread scenario", async () => {
		const parseScenario = await loadParseScenario();
		const file = join(import.meta.dirname, "..", "..", "..", "scenarios", "peer-thread.json");
		expect(parseScenario(JSON.parse(readFileSync(file, "utf8")))).toMatchObject({ allowGrants: 1 });
	});
});

describe("runScenario and a grant item", () => {
	it("presses Allow once, and the run is then done with no open item", async () => {
		const { result, pressed } = await runOnce({ allowGrants: 1 }, [GRANT]);
		expect(pressed).toEqual([{ actionHash: GRANT.actionHash, decision: "allow" }]);
		expect(result.stopped).toBe("done");
		expect(result.passed).toBe(true);
	});

	it("presses nothing with no allowGrants", async () => {
		const { result, pressed } = await runOnce({}, [GRANT]);
		expect(pressed).toEqual([]);
		expect(result.passed).toBe(false);
	});

	it("presses no steer item and no board post", async () => {
		const { result, pressed } = await runOnce({ allowGrants: 3 }, [STEER, POST]);
		expect(pressed).toEqual([]);
		expect(result.passed).toBe(false);
	});

	it("presses no more items than allowGrants", async () => {
		let added = false;
		const { result, pressed } = await runOnce({ allowGrants: 1 }, [GRANT], {}, (run) => {
			if (added || run.attention.length > 0) return;
			added = true;
			run.attention = [SECOND];
		});
		expect(pressed).toEqual([{ actionHash: GRANT.actionHash, decision: "allow" }]);
		expect(result.passed).toBe(false);
	});

	it("does not press the same item again when its start failed", async () => {
		const { pressed } = await runOnce({ allowGrants: 3 }, [GRANT], { keepsPressedItems: true });
		expect(pressed).toEqual([{ actionHash: GRANT.actionHash, decision: "allow" }]);
	});
});
