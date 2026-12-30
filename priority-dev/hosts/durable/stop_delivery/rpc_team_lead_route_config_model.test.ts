import { beforeEach, describe, expect, it } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { fakeTeamLeadMachine, modelTable, openRouterList, readsOpenRouter } from "../test_support/fake_team_lead_machine.ts";
import { createRpcTeamLeadRoute } from "./rpc_team_lead_route.ts";
import type { StartedProcess, TeamLeadRoute } from "./team_lead_route.ts";

// Slice 17, One config file sets the models, and the page edits it: `start` takes `model`, which wins over the model and the flags of the route.
// A start on a model that no model list holds starts nothing (slice 12).

const FLASH = "openrouter/mistralai/mistral-5-flash";

beforeEach(() => {
	resetOpened();
});

type Start = (task: string, options: { model?: string; subAgentModel?: string; onStarted?(lead: StartedProcess): Promise<void> }) => Promise<StartedProcess>;

function routeWith(o: { pi: string[]; openRouter?: string[] }) {
	const machine = fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess, false, {
		run: async (argv) => {
			if (argv[0] === "cat") return undefined;
			const stdout = readsOpenRouter(argv) ? openRouterList(o.openRouter ?? []) : modelTable(o.pi);
			return { exitCode: 0, stdout, stderr: "" };
		},
	});
	const route: TeamLeadRoute = createRpcTeamLeadRoute({ machine, codingHarness: piHarness, model: "openrouter/host/model", extraArgs: ["--provider", "nvidia", "--model", "flag/model"], sessionDir: "/tmp/priority-dev/sessions" });
	return { route, start: route.start as Start };
}

const argvOf = (at: number) => opened.calls[at]!.options.argv;
const flagValues = (argv: readonly string[], flag: string) => argv.flatMap((arg, at) => (arg === flag ? [argv[at + 1]] : []));

describe("a start with a model", () => {
	it("runs on that model and not on the flags of the route, records it, and keeps it at a restart", async () => {
		const { route, start } = routeWith({ pi: ["openrouter/c/lead", "nvidia/flag/model"] });
		const saved: StartedProcess[] = [];
		const started = await start("Fix the reader", { model: "openrouter/c/lead", onStarted: async (lead) => void saved.push(lead) });
		expect([flagValues(argvOf(0), "--provider"), flagValues(argvOf(0), "--model")]).toEqual([["openrouter"], ["c/lead"]]);
		expect([started.model, saved[0]?.model]).toEqual(["openrouter/c/lead", "openrouter/c/lead"]);
		await route.restart(started.childId);
		expect(flagValues(argvOf(1), "--model")).toEqual(["c/lead"]);
	});

	it("takes a model that only the list of OpenRouter holds", async () => {
		const { start } = routeWith({ pi: [], openRouter: ["mistralai/mistral-5-flash"] });
		expect((await start("Fix the reader", { model: FLASH })).model).toBe(FLASH);
		expect(flagValues(argvOf(0), "--model")).toEqual(["mistralai/mistral-5-flash"]);
	});

	it("starts nothing, and names the model, when no list holds it", async () => {
		const { start } = routeWith({ pi: [`${FLASH}-2`], openRouter: ["mistralai/mistral-5"] });
		const saved: StartedProcess[] = [];
		await expect(start("Fix the reader", { model: FLASH, onStarted: async (lead) => void saved.push(lead) })).rejects.toThrow(FLASH);
		expect(opened.calls).toEqual([]);
		expect(saved).toEqual([]);
	});

	it("keeps the flags of the route with no model", async () => {
		const { start } = routeWith({ pi: ["nvidia/flag/model"] });
		expect((await start("Fix the reader", {})).model).toBe("nvidia/flag/model");
	});
});
