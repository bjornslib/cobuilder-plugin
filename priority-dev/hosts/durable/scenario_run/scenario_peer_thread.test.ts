import { execFile } from "node:child_process";
import type * as ChildProcess from "node:child_process";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { entryAt, loadParseScenario, loadRunChecks, runView, scriptedPorts } from "../test_support/scenario_modules.ts";
import { loadHostArgs } from "../test_support/telegram_scenario_modules.ts";
import { REMOTE_HOME, studioEnvValue, vaultValueOf } from "./scenario_remote.ts";
import type { Check } from "./scenario_types.ts";

// Slice 21, E7: the check `peerReply` reads the `board` results of a run, and PRIORITY_VAULT_DIR moves the vault folder of the runner and its host.
// execFile is faked, so no test reaches ssh.

vi.mock("node:child_process", async (importOriginal) => ({ ...(await importOriginal<typeof ChildProcess>()), execFile: vi.fn() }));

const MARKER = "PEER-REPLY-7f3a";
const LEAD_A = "/root/agent-a";
const LEAD_B = "/root/agent-b";
const CHECK = { peerReply: MARKER } as unknown as Check;

/** One post as a `read_thread` result of Board shows it. */
const post = (author: string, text: string, n: number) => ({ message_id: `m${n}`, thread_id: "m1", channel_name: "findings", author, created_at: "2026-12-22T10:00:00.000Z", text_preview: text, n_chars: text.length, truncated: false });

const thread = (rootAuthor: string, ...replies: [string, string][]) =>
	JSON.stringify({ view: "full", status: "open", status_message_id: null, root_post: post(rootAuthor, "The build is blocked.", 1), results: replies.map(([author, text], at) => post(author, text, at + 2)), has_more: false, next_cursor: null });

const PEER = thread(LEAD_A, [LEAD_B, `Use the new flag. ${MARKER}`]);

async function peerReply(results: string[], tool = "board") {
	const runChecks = await loadRunChecks();
	const entries = results.map((text, at) => entryAt(at + 1, "tool-result", text, { tool }));
	const [result] = await runChecks([CHECK], runView({ conversations: [{ id: "orch-1", kind: "orchestrator", entries }] }), scriptedPorts().ports);
	return result;
}

describe("parseScenario with peerReply", () => {
	const scenario = (check: object) => ({ name: "peer-thread", goal: "g", expect: [check], maxCostUsd: 1, maxMinutes: 5 });

	it("keeps the check with its marker", async () => {
		const parseScenario = await loadParseScenario();
		expect(() => parseScenario(scenario(CHECK))).not.toThrow();
		expect(parseScenario(scenario(CHECK)).expect).toEqual([CHECK]);
	});

	it("refuses an empty marker, and names the field", async () => {
		const parseScenario = await loadParseScenario();
		expect(() => parseScenario(scenario({ peerReply: "" }))).toThrow(/expect\[0\]\.peerReply/);
	});
});

describe("peerReply", () => {
	it("passes when another team lead replies with the marker", async () => {
		const result = await peerReply([PEER]);
		expect(result?.ok).toBe(true);
		expect(result?.detail).toContain(MARKER);
	});

	it("passes on a later result, after an error text and a thread with no reply", async () => {
		const result = await peerReply(["The board tool cannot reply: it only reads.", thread(LEAD_A), PEER]);
		expect(result?.ok).toBe(true);
	});

	it.each([
		["the marker reply is the root author's own", [thread(LEAD_A, [LEAD_A, MARKER], [LEAD_B, "Seen."])]],
		["the marker reply is by /root", [thread(LEAD_A, ["/root", MARKER])]],
		["the root post is by /root", [thread("/root", [LEAD_B, MARKER])]],
		["no reply holds the marker", [thread(LEAD_A, [LEAD_B, "Use the new flag."])]],
		["the result is not JSON", [`${LEAD_A} ${LEAD_B} ${MARKER}`]],
		["the JSON result is a thread list, not a thread", [JSON.stringify({ channel_name: "findings", results: [{ thread_id: "m1", reply_count: 1, latest_reply: post(LEAD_B, MARKER, 2) }] })]],
		["there is no board result", []],
	])("fails when %s", async (_why, results) => {
		const result = await peerReply(results);
		expect(result?.ok).toBe(false);
		expect(result?.detail).toContain(MARKER);
	});

	it("fails when the thread is a result of another tool", async () => {
		const result = await peerReply([PEER], "inspect_workspace");
		expect(result?.ok).toBe(false);
		expect(result?.detail).toContain(MARKER);
	});
});

describe("PRIORITY_VAULT_DIR", () => {
	const VAULT = "/teamspace/studios/this_studio/other-home/vault";
	const START = { port: 62700, storeFile: "/tmp/scenario-store/store.json", jobsRoot: `${REMOTE_HOME}/scenario-jobs/run-1` };
	const saved = process.env.PRIORITY_VAULT_DIR;
	/** The remote commands that ssh got. */
	let commands: string[] = [];

	beforeEach(() => {
		delete process.env.PRIORITY_VAULT_DIR;
		commands = [];
		vi.mocked(execFile).mockImplementation(((_file: string, args: string[], _options: unknown, done: (error: null, stdout: string, stderr: string) => void) => {
			commands.push(args.at(-1) as string);
			done(null, "OPENROUTER_API_KEY=model-key\n", "");
		}) as unknown as typeof execFile);
	});

	afterEach(() => {
		if (saved === undefined) delete process.env.PRIORITY_VAULT_DIR;
		else process.env.PRIORITY_VAULT_DIR = saved;
	});

	const vaultArg = async () => {
		const argv = (await loadHostArgs())(START);
		return argv[argv.indexOf("--vault-dir") + 1];
	};

	it("is the vault folder of the host", async () => {
		process.env.PRIORITY_VAULT_DIR = VAULT;
		expect(await vaultArg()).toBe(VAULT);
	});

	it("moves the .env of the model key beside it", async () => {
		process.env.PRIORITY_VAULT_DIR = VAULT;
		expect(await studioEnvValue("OPENROUTER_API_KEY")).toBe("model-key");
		expect(commands).toEqual(["'cat' '/teamspace/studios/this_studio/other-home/.env'"]);
	});

	it("is the folder that the runner reads vault values from", async () => {
		process.env.PRIORITY_VAULT_DIR = VAULT;
		await vaultValueOf("DEPLOY_TOKEN");
		expect(commands).toEqual([`'cat' '${VAULT}/DEPLOY_TOKEN'`]);
	});

	it("unset, keeps the vault folder and the .env of today", async () => {
		expect(await vaultArg()).toBe(`${REMOTE_HOME}/secrets`);
		await studioEnvValue("OPENROUTER_API_KEY");
		await vaultValueOf("DEPLOY_TOKEN");
		expect(commands).toEqual([`'cat' '${REMOTE_HOME}/.env'`, `'cat' '${REMOTE_HOME}/secrets/DEPLOY_TOKEN'`]);
	});
});
