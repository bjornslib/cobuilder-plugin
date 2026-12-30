import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { leadThreadEntries } from "../conversation_view/lead_thread_entries.ts";
import { webPageState } from "../engineer_channels/web_page_state.ts";
import { startOversightHost } from "../team_lead_oversight/oversight_host.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeTeamLeadMachine } from "../test_support/fake_team_lead_machine.ts";
import { gatedModel } from "../test_support/gated_model.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { loadCreateRedactor, TOKEN, TOKEN_NAME, VAULT_DIR, vaultFile } from "../test_support/secret_sharing_modules.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import { context, isIdle, textsOf, waitUntil } from "../test_support/transcript_reader.ts";
import type { TeamLeadRoute } from "./team_lead_route.ts";
import { sessionReadOf } from "../test_support/session_read_argv.ts";

// openrig-borrowings slice 2: every stop reaches the orchestrator, also a stop whose session cannot be read. The real route and host;
// only the process `open` and the commands of the two machines are fakes.

const TIMEOUT = 60_000;
const DENIED = `cat: session.jsonl: Permission denied for ${TOKEN}`;

/** Which read of the session file goes wrong: that of the route before it calls the stop handler, or those of the host after. */
type Fault = "route cat" | "host cat" | "no session id";

type Result = { exitCode: number; stdout: string; stderr: string };
const ran = (stdout: string): Result => ({ exitCode: 0, stdout, stderr: "" });
const denied: Result = { exitCode: 1, stdout: "", stderr: DENIED };

/** The session file of the lead: its header, when it names a session id, and its last response. */
function sessionText(leaf: string, named: boolean): string {
	const header = { type: "session", version: 3, id: "lead-session", cwd: "/work/app" };
	const message = { type: "message", id: leaf, message: { role: "assistant", content: [{ type: "text", text: `Last response of ${leaf}.` }] } };
	return (named ? [header, message] : [message]).map((line) => `${JSON.stringify(line)}\n`).join("");
}

function printed(leaf: string): Result {
	const reading = { session_id: "lead-session", leaf_id: leaf, brief: "digest-current", status: "done", needs_human: false, priority: "P2", steps: [], abstain: null };
	return ran(JSON.stringify({ ...reading, digest: { ran: leaf, result: "Done.", open_items: [], decisions: [] } }));
}

/** The two machine ports of one scene. `state` holds the newest leaf of the lead and what goes wrong now. */
function machines() {
	const state: { leaf: string; fault?: Fault } = { leaf: "m1" };
	const route = async (argv: string[]) => (state.fault === "route cat" ? denied : sessionReadOf(argv) !== undefined ? ran(sessionText(state.leaf, true)) : undefined);
	const host: ProcessPort = {
		async run(argv) {
			if (argv[0] === "ls" && argv.at(-1) === VAULT_DIR) return ran(`${TOKEN_NAME}\n`);
			if (argv[0] === "cat" && argv[1] === vaultFile(TOKEN_NAME)) return ran(`${TOKEN}\n`);
			if (sessionReadOf(argv) !== undefined) return state.fault === "host cat" ? denied : ran(sessionText(state.leaf, state.fault !== "no session id"));
			return argv.includes("read") ? printed(state.leaf) : { exitCode: 127, stdout: "", stderr: "fake: no such command" };
		},
	};
	return { state, route, host };
}

beforeEach(() => resetOpened());

/** The real oversight host over the real RPC route, with one started team lead and a vault of one secret. */
async function openScene() {
	const storeFile = join(mkdtempSync(join(tmpdir(), "unreadable-stop-")), "store.sqlite");
	const { state, route: runOnMachine, host: ports } = machines();
	const machine = fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess, false, { run: runOnMachine });
	const route = (await loadCreateRpcTeamLeadRoute())({ machine, sessionDir: "/tmp/priority-dev-unreadable" } as never) as TeamLeadRoute;
	let stopHandler: Parameters<TeamLeadRoute["onStop"]>[0] | undefined;
	const host = await startOversightHost({
		storeFile,
		model: SCRIPTED_MODEL,
		models: gatedModel().models,
		route: { ...route, onStop: (handler) => route.onStop((stopHandler = handler)) },
		ports,
		notifier: (await fakeNotifier(storeFile)).notifier,
		secrets: { vaultDir: VAULT_DIR, redactor: (await loadCreateRedactor())({ env: {} }) },
	});
	onTestFinished(() => host.harness.close(context));
	const { childId } = await host.startTeamLead("Fix the reader queue");
	const inputs = () => textsOf(host.harness, host.orchestratorId, "user");
	const idle = () => waitUntil(() => isIdle(host.harness, host.orchestratorId), (value) => value, 5000);
	return {
		state,
		childId,
		name: host.leadName(childId)!,
		/** A stop, as the route reports it, of a team lead that the host holds no transcript ref for. The real route knows none such. */
		stopOf: (stop: { childId: string; leafId: string }) => Promise.resolve(stopHandler?.(stop)).catch(() => {}),
		/** The team lead process says that its run ended. */
		/** The lead thread once it has `count` entries, or what there is after 5 seconds. */
		threadOf: (count: number) => waitUntil(async () => (await leadThreadEntries(host)).get(childId) ?? [], (entries) => entries.length >= count, 5000),
		settle: () => opened.calls[0]!.process.emitStdout(`${JSON.stringify({ type: "agent_settled" })}\n`),
		/** The inputs of the orchestrator once there are `count` of them and it is idle, or what there is after 5 seconds. */
		async inputsOf(count: number) {
			await waitUntil(inputs, (found) => found.length >= count, 5000);
			await idle();
			return inputs();
		},
		reading: async () => ((await webPageState(host, storeFile)).teamLeads.find((lead) => lead.id === childId) as { reading?: unknown } | undefined)?.reading,
	};
}

/** The one input of a stop that could not be read: who, that it stopped, that its session was not read, and why, with no vault value. */
function expectUnreadStopInput(inputs: string[], { childId, name }: { childId: string; name: string }, cause: RegExp) {
	expect(inputs, inputs.join("\n---\n")).toHaveLength(1);
	const [input = ""] = inputs;
	expect(input.includes(childId) || input.includes(name), `names the team lead: ${input}`).toBe(true);
	expect(input).toMatch(/stopped/i);
	expect(input).toMatch(/session/i);
	expect(input).toMatch(/(not|n't) (be )?read/i);
	expect(input).toMatch(cause);
	expect(input).not.toContain(TOKEN);
}

const UNREADABLE: [string, Fault, RegExp][] = [
	["the route cannot read the newest leaf", "route cat", /Permission denied/],
	["the host cannot read the session file", "host cat", /Permission denied/],
	["the session file names no session id", "no session id", /names no session id/],
];

describe("a stop of a team lead whose session cannot be read", () => {
	it.each(UNREADABLE)("gives the orchestrator one input, and the page the cause, when %s", { timeout: TIMEOUT }, async (_name, fault, cause) => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		onTestFinished(() => void vi.restoreAllMocks());
		const scene = await openScene();
		scene.state.fault = fault;
		scene.settle();
		const inputs = await scene.inputsOf(1);
		expectUnreadStopInput(inputs, scene, cause);
		const reading = await scene.reading();
		expect(reading).toEqual({ state: "not read", cause: expect.stringMatching(cause) });
		expect(JSON.stringify(reading)).not.toContain(TOKEN);

		scene.state.fault = undefined;
		scene.state.leaf = "m2";
		scene.settle();
		const later = await scene.inputsOf(2);
		expect(later, later.join("\n---\n")).toHaveLength(2);
		expect(later[0]).toBe(inputs[0]);
		expect(later[1]).toContain("Last response of m2.");
		expect(await scene.reading()).toEqual({ state: "read" });
	});

	it.each(UNREADABLE)("shows in the lead thread with its cause and no secret when %s", { timeout: TIMEOUT }, async (_name, fault, cause) => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		onTestFinished(() => void vi.restoreAllMocks());
		const scene = await openScene();
		scene.state.fault = fault;
		scene.settle();
		await scene.inputsOf(1);
		const thread = await scene.threadOf(1);
		expect(thread, "one entry for the unread stop").toHaveLength(1);
		expect(thread[0]).toMatchObject({ kind: "stop", reading: { state: "not read" } });
		expect(JSON.stringify(thread[0])).toMatch(cause);
		expect(JSON.stringify(thread)).not.toContain(TOKEN);
		if (fault !== "no session id") expect(JSON.stringify(thread)).toContain(`[secret:${TOKEN_NAME}]`);

		scene.state.fault = undefined;
		scene.state.leaf = "m2";
		scene.settle();
		await scene.inputsOf(2);
		const later = await scene.threadOf(2);
		expect(later, JSON.stringify(later)).toHaveLength(2);
		expect(later[0]).toEqual(thread[0]);
		expect(later[1]).toMatchObject({ kind: "stop", text: "Last response of m2.", reading: { state: "read" } });
	});

	it("gives the orchestrator one input when the host holds no transcript ref for the team lead", { timeout: TIMEOUT }, async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		onTestFinished(() => void vi.restoreAllMocks());
		const scene = await openScene();
		const ghost = "team-lead-ghost";
		await scene.stopOf({ childId: ghost, leafId: "m1" });
		expectUnreadStopInput(await scene.inputsOf(1), { childId: ghost, name: ghost }, /transcript ref/);
	});
});
