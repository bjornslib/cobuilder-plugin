import { setTimeout as pause } from "node:timers/promises";
import { beforeEach, describe, expect, it } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { type FakeMachineOverrides, type FakeOpen, fakeTeamLeadMachine } from "../test_support/fake_team_lead_machine.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import type { TeamLeadRoute } from "./team_lead_route.ts";

// openrig-borrowings slice 22: `onExit` gets each end of the current process that the host did not cause. A lost ssh link rejects
// `exited` and gives no exit code, so it is not an end of the team lead.

beforeEach(() => resetOpened());

async function scene(o: { open?: FakeOpen; run?: FakeMachineOverrides["run"]; launched?: boolean } = {}) {
	const create = await loadCreateRpcTeamLeadRoute();
	const machine = fakeTeamLeadMachine("/work/box", {}, o.open ?? fakeOpenProcess, false, o.run === undefined ? {} : { run: o.run });
	const launch = o.launched === true ? { vaultDir: "/vault", modelKeyEnv: [], envFile: "/no.env", piPath: "/bin/pi" } : undefined;
	const route = create({ machine, sessionDir: "/tmp/priority-dev/sessions", ...(launch === undefined ? {} : { launch }) }) as TeamLeadRoute;
	expect(typeof route.onExit, "the route must have `onExit`").toBe("function");
	const exits: string[] = [];
	route.onExit!(({ childId }) => void exits.push(childId));
	return { route, exits, process: (index: number) => opened.calls[index]!.process };
}

const settle = () => pause(100);

describe("the exit signal of the route", () => {
	it.each([0, 1, 137])("names the team lead whose process ends by itself with code %i, once, and no other", async (code) => {
		const h = await scene();
		await h.route.start("Fix the reader");
		const second = await h.route.start("Fix the writer");
		await settle();
		expect(h.exits).toEqual([]);
		h.process(1).exit(code);
		await settle();
		expect(h.exits).toEqual([second.childId]);
	});

	it("is silent for the processes that a host stop ends, also when they end while the stop runs", async () => {
		const h = await scene();
		await h.route.start("Fix the reader");
		const stopped = h.route.close!();
		h.process(0).exit(0);
		await stopped;
		await settle();
		expect(h.exits).toEqual([]);
	});

	it("is silent for the old process of a restart, and signals the end of the new one", async () => {
		const h = await scene();
		const { childId } = await h.route.start("Fix the reader");
		await h.route.restart(childId);
		h.process(0).exit(143);
		await settle();
		expect(h.exits).toEqual([]);
		h.process(1).exit(1);
		await settle();
		expect(h.exits).toEqual([childId]);
	});

	it("is silent for an old process that the restart kills before it starts the new one", async () => {
		let kill = () => {};
		const h = await scene({
			launched: true,
			run: async (argv) => {
				if (argv.some((arg) => /\/proc(?![\w-])/.test(arg)) && !argv.includes("narrowed-launch")) {
					kill();
					await settle();
					return { exitCode: 0, stdout: "", stderr: "" };
				}
				return undefined;
			},
		});
		const { childId } = await h.route.start("Fix the reader");
		kill = () => h.process(0).exit(137);
		await h.route.restart(childId);
		await settle();
		expect(opened.calls).toHaveLength(2);
		expect(h.exits).toEqual([]);
		h.process(1).exit(1);
		await settle();
		expect(h.exits).toEqual([childId]);
	});

	it("is silent when the link to the process is lost, and signals a real end of another lead", async () => {
		const links: ((error: Error) => void)[] = [];
		const open: FakeOpen = async (connection, options) => {
			const process = await fakeOpenProcess(connection, options);
			const lost = new Promise<number>((_, reject) => links.push(reject));
			return { ...process, exited: Promise.race([process.exited, lost]) };
		};
		const h = await scene({ open });
		const first = await h.route.start("Fix the reader");
		const second = await h.route.start("Fix the writer");
		links[0]!(new Error("ssh: connection closed"));
		await settle();
		expect(h.exits).toEqual([]);
		expect(h.route.running!(first.childId), "a lead with a lost link has no process to write to").toBe(false);
		h.process(1).exit(1);
		await settle();
		expect(h.exits).toEqual([second.childId]);
	});
});
