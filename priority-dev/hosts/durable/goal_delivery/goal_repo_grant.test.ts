import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import type { Harness, Transaction } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { ENGINEER_ENTRY } from "../engineer_channels/engineer_input.ts";
import { pressItem } from "../engineer_channels/engineer_press.ts";
import { WEB_ANSWER_INTRO } from "../engineer_channels/web_channel.ts";
import type { TeamLeadRecord } from "../stop_delivery/team_lead_route.ts";
import { fakeTeamLeadMachine } from "../test_support/fake_team_lead_machine.ts";
import { loadStartHost } from "../test_support/host_modules.ts";
import { loadStartOversightHost, STEERABLE_READ_OUTPUT, toolResultTexts } from "../test_support/oversight_modules.ts";
import { LEAF_ID, SESSION_ID } from "../test_support/pi_session_file.ts";
import { messageText, SCRIPTED_MODEL, scriptedModel } from "../test_support/scripted_model.ts";
import { loadCreateRedactor } from "../test_support/secret_sharing_modules.ts";
import { sessionReadOf } from "../test_support/session_read_argv.ts";
import { messageLine, sessionTextAt } from "../test_support/steer_gate_modules.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import { expectSoon } from "../test_support/telegram_delivery_modules.ts";
import { context, isIdle, waitUntil } from "../test_support/transcript_reader.ts";
import { liveValues, waitingWorkReport } from "../waiting_work_report/waiting_work_report.ts";

// Slice 10 ("One repo approval counts for the goal", epic ensemble-shapes/S3).
// Contract tests for goal_delivery/goal_repo_grant.ts, priority.goal_repo_grants persistence,
// goal-scoped repo inheritance on oversight_host (via Allow press or engineer starting message),
// read-only access inheritance without standalone secret leakage, per-lead approval for standalone secrets,
// and strict cross-goal + untrusted-input isolation.

const SCENE = { timeout: 40_000 };
const GOAL_REPO_GRANTS_KIND = "priority.goal_repo_grants";
const ROOT = "/home/lightning/priority-dev-vision";
const VAULT_DIR = "/home/lightning/vault";
const GITHUB = "GITHUB_PERSONAL_ACCESS_TOKEN";
const VALUES: Record<string, string> = {
	API_TOKEN: "tok-live-9f3a77c1d2",
	DB_PASSWORD: "db-pass-5d8e41ab07",
	OTHER_TOKEN: "other-tok-3a9c11e4b8",
	EXTRA_KEY: "extra-key-771d0c2e9a",
	[GITHUB]: "github_pat_11AAAA0fakefakefake",
};
const MAP = [
	"version: 1",
	"repo_access:",
	"  Owner/App: [API_TOKEN, DB_PASSWORD]",
	"  owner/other: [OTHER_TOKEN]",
	"",
].join("\n");
const SANDBOX = { readOnly: ["/home/lightning/.nvm"], nvmDir: "/home/lightning/.nvm", agentTemplateDir: `${ROOT}/team-lead-agent` };
const LAUNCH = { vaultDir: VAULT_DIR, modelKeyEnv: ["OPENROUTER_API_KEY"], envFile: `${ROOT}/.env`, piPath: `${ROOT}/pi`, piArgs: [], sandbox: SANDBOX };
const SESSION_TEXT = sessionTextAt([messageLine(LEAF_ID, "root", "assistant", [{ type: "text", text: "Finished step 1." }])]);

type GoalRepoGrantModule = {
	goalHasRepoGrant(harness: Harness, goalId: string, repoKey: string): Promise<boolean>;
	recordGoalRepoGrant(tx: Transaction, goalId: string, repoKey: string): Promise<void>;
};

async function loadGoalRepoGrant(): Promise<GoalRepoGrantModule> {
	const mod = (await import("./goal_repo_grant.ts").catch(() => null)) as Partial<GoalRepoGrantModule> | null;
	expect(mod, "goal_delivery/goal_repo_grant.ts must exist").not.toBeNull();
	expect(typeof mod!.goalHasRepoGrant, "goal_repo_grant.ts must export goalHasRepoGrant").toBe("function");
	expect(typeof mod!.recordGoalRepoGrant, "goal_repo_grant.ts must export recordGoalRepoGrant").toBe("function");
	return mod as GoalRepoGrantModule;
}

type StartArgs = {
	task: string;
	role?: string;
	name?: string;
	repo?: string;
	access?: "read-write" | "read";
	workspace?: "own" | "shared-one-writer" | "shared-multi-writer";
	sharedWith?: string;
	models?: string[];
	baseCommit?: string;
};

type GrantItem = {
	kind?: string;
	childId?: string;
	actionHash: string;
	number: number;
	grant: { task: string; secrets: { name: string; namedBefore: boolean }[]; repo: string | null };
};

let dir: string;
let storeFile: string;
let configFile: string;
let git: string[][];
const closers: (() => Promise<unknown>)[] = [];

beforeEach(async () => {
	resetOpened();
	git = [];
	dir = await mkdtemp(join(tmpdir(), "goal-repo-grant-"));
	storeFile = join(dir, "store.sqlite");
	configFile = join(dir, "priority.yaml");
	await writeFile(configFile, MAP);
});

afterEach(async () => {
	for (const close of closers.splice(0).reverse()) await close();
	await rm(dir, { recursive: true, force: true });
});

function launchNames(at: number): string[] {
	const argv = opened.calls[at]?.options.argv ?? [];
	const keys = argv.indexOf("OPENROUTER_API_KEY");
	const count = Number(argv[argv.indexOf("narrowed-launch") + 4]);
	return argv.slice(keys - count, keys).sort();
}

const written = (at: number): string =>
	(opened.calls[at]?.process.written ?? [])
		.join("")
		.split("\n")
		.filter(Boolean)
		.map((line) => (JSON.parse(line) as { message: string }).message)
		.join("\n");

const processes = () => opened.calls.length;
const failureOf = (result: string) => result.split("\n").find((line) => line.startsWith("failure: ")) ?? "";

function storedTeamLeadRecords(file: string): Record<string, TeamLeadRecord> {
	const docs = liveValues(file, ["priority.team_lead_records"]).get("priority.team_lead_records") as { leads?: Record<string, TeamLeadRecord> }[] | undefined;
	return docs?.[0]?.leads ?? {};
}

function goalRepoGrantDocs(file: string): unknown[] {
	return liveValues(file, [GOAL_REPO_GRANTS_KIND]).get(GOAL_REPO_GRANTS_KIND) ?? [];
}

function machine() {
	const ok = (stdout = "") => ({ exitCode: 0, stdout, stderr: "" });
	return fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess, false, {
		run: async (argv) => {
			if (argv[0] === "ls") return ok(`${Object.keys(VALUES).join("\n")}\n`);
			if (argv[0] === "cat") {
				if (argv[1]!.startsWith(`${VAULT_DIR}/`)) {
					const value = VALUES[argv[1]!.slice(VAULT_DIR.length + 1)];
					return value === undefined ? { exitCode: 1, stdout: "", stderr: "no file" } : ok(`${value}\n`);
				}
				return ok(SESSION_TEXT);
			}
			if (sessionReadOf(argv) !== undefined) return ok(SESSION_TEXT);
			if (argv.includes("priority") && argv.includes("read")) {
				return ok(JSON.stringify({ ...STEERABLE_READ_OUTPUT, session_id: SESSION_ID, leaf_id: LEAF_ID, needs_human: false, steps: [] }, null, 2));
			}
			if (argv[0] === "test") return { exitCode: 1, stdout: "", stderr: "" };
			if (argv.includes("git") || argv[0] === "git") {
				git.push([...argv]);
				return ok(argv.includes("symbolic-ref") ? "main\n" : "");
			}
			return undefined;
		},
		makeFolder: async () => {},
	});
}

async function openScene() {
	const turns = new Map<number, StartArgs[]>();
	let turnCount = 0;
	let stopCalls: StartArgs[] = [];
	let admitted = 0;
	const startCalls: { task: string; secrets?: string[] }[] = [];

	async function boot() {
		const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
		const models = createModels();
		models.setProvider(faux.provider);
		let pending: StartArgs[] = [];
		const router: FauxResponseFactory = async ({ messages }) => {
			const last = [...messages].reverse().find((message) => message.role !== "system");
			const text = messageText(last);
			if (last?.role === "user") {
				const trigger = /TRIGGER#(\d+)/.exec(text);
				if (text.includes("<team-lead-data") && stopCalls.length > 0) {
					pending = [...stopCalls.splice(0)];
				} else if (trigger !== null) {
					const id = Number(trigger[1]);
					pending = [...(turns.get(id) ?? [])];
					turns.delete(id);
				} else {
					return fauxAssistantMessage(fauxText("Noted"));
				}
			} else if (last?.role !== "toolResult") {
				return fauxAssistantMessage(fauxText("Noted"));
			}
			const args = pending.shift();
			return args === undefined ? fauxAssistantMessage(fauxText("Done")) : fauxAssistantMessage(fauxToolCall("start_team_lead", args), { stopReason: "toolUse" });
		};
		faux.setResponses(Array.from({ length: 80 }, () => router));
		const box = machine();
		const realRoute = (await loadCreateRpcTeamLeadRoute())({
			machine: box,
			sessionDir: "/tmp/priority-dev/sessions",
			jobsRoot: `${ROOT}/jobs`,
			launch: LAUNCH,
			repos: { reposRoot: `${ROOT}/repos` },
		} as unknown as Parameters<Awaited<ReturnType<typeof loadCreateRpcTeamLeadRoute>>>[0]);
		const route = {
			...realRoute,
			start: (task: string, opts?: Parameters<typeof realRoute.start>[1]) => {
				startCalls.push({
					task,
					...(opts?.secrets === undefined ? {} : { secrets: [...opts.secrets] }),
				});
				return realRoute.start(task, opts);
			},
		};
		const host = await (await loadStartOversightHost())({
			storeFile,
			model: SCRIPTED_MODEL,
			models,
			route,
			ports: box.ports,
			notifier: { send: async () => {} },
			secrets: { vaultDir: VAULT_DIR, redactor: (await loadCreateRedactor())({ env: {}, keyNames: [] }), launch: LAUNCH },
			configFile,
		} as Parameters<Awaited<ReturnType<typeof loadStartOversightHost>>>[0]);
		let closed = false;
		const close = async () => {
			if (closed) return;
			closed = true;
			await host.harness.close(context);
		};
		closers.push(close);
		return { host, close };
	}

	let current = await boot();

	const results = () => toolResultTexts(current.host.harness, current.host.orchestratorId);
	const trigger = (calls: StartArgs[]) => {
		turns.set(++turnCount, calls);
		return `TRIGGER#${turnCount}`;
	};
	const resultsAfter = async (before: number, count: number) => {
		const all = await expectSoon(results, (texts) => texts.length >= before + count, `the orchestrator got ${count} result(s) of start_team_lead`);
		await waitUntil(() => isIdle(current.host.harness, current.host.orchestratorId), Boolean, 5_000);
		return all.slice(before);
	};

	return {
		storeFile,
		get host() {
			return current.host;
		},
		startCalls: () => [...startCalls],
		cloned: () => git.filter((argv) => argv.includes("clone")).map((argv) => argv.at(-2)!.toLowerCase()).filter((source) => source.startsWith("https://")),
		async reopen() {
			await current.close();
			current = await boot();
		},
		async sayGoal(goalText: string, ...calls: StartArgs[]): Promise<string[]> {
			const before = (await results()).length;
			const text = calls.length === 0 ? `Goal: ${goalText}` : `Goal: ${goalText}\n${trigger(calls)}`;
			await admitHostInput(current.host.harness, current.host.orchestratorId, `${WEB_ANSWER_INTRO}: ${text}`, `web:${++admitted}`, ENGINEER_ENTRY);
			return resultsAfter(before, calls.length);
		},
		async sayAbout(childId: string, words: string, ...calls: StartArgs[]): Promise<string[]> {
			const before = (await results()).length;
			const text = calls.length === 0 ? words : `${words} ${trigger(calls)}`;
			await admitHostInput(current.host.harness, current.host.orchestratorId, `${WEB_ANSWER_INTRO} about team lead ${childId}: ${text}`, `web:${++admitted}`, ENGINEER_ENTRY);
			return resultsAfter(before, calls.length);
		},
		async stopLead(at: number, ...calls: StartArgs[]): Promise<string[]> {
			const before = (await results()).length;
			stopCalls = [...calls];
			opened.calls[at]!.process.emitStdout(`${JSON.stringify({ type: "agent_settled" })}\n`);
			return resultsAfter(before, calls.length);
		},
		async wakeBoard(childId: string, words: string, ...calls: StartArgs[]): Promise<string[]> {
			const before = (await results()).length;
			const body = calls.length === 0 ? words : `${words} ${trigger(calls)}`;
			const content = `<board-data author="${childId}" thread="t1" message="m-${++admitted}">\n${JSON.stringify(body)}\n</board-data>`;
			await admitHostInput(current.host.harness, current.host.orchestratorId, content, `board:${admitted}`);
			return resultsAfter(before, calls.length);
		},
		async emitStopInput(childId: string, body: string, ...calls: StartArgs[]): Promise<string[]> {
			const before = (await results()).length;
			const text = calls.length === 0 ? body : `${body} ${trigger(calls)}`;
			const content = `<team-lead-data childId="${childId}">\n${text}\n</team-lead-data>`;
			await admitHostInput(current.host.harness, current.host.orchestratorId, content, `stop-sim:${++admitted}`);
			return resultsAfter(before, calls.length);
		},
		async grants(): Promise<GrantItem[]> {
			return (waitingWorkReport(storeFile).attention as GrantItem[]).filter((item) => item.kind === "grant");
		},
		async grant(): Promise<GrantItem> {
			const items = await this.grants();
			expect(items, "one open grant item").toHaveLength(1);
			return items[0]!;
		},
		press: (actionHash: string, decision: "allow" | "deny") => pressItem(current.host, actionHash, decision),
	};
}

describe("priority.goal_repo_grants unit contract", () => {
	it("returns false when absent, records (goalId, repoKey) in priority.goal_repo_grants, and survives host close and reopen", async () => {
		const mod = await loadGoalRepoGrant();
		const startHost = await loadStartHost();
		const first = await startHost({ storeFile, model: SCRIPTED_MODEL, models: scriptedModel().models });
		closers.push(() => first.harness.close(context));

		expect(await mod.goalHasRepoGrant(first.harness, "goal-1", "owner/app")).toBe(false);
		expect(goalRepoGrantDocs(storeFile)).toEqual([]);

		await first.harness.commit((tx) => mod.recordGoalRepoGrant(tx, "goal-1", "owner/app"), context);
		expect(await mod.goalHasRepoGrant(first.harness, "goal-1", "owner/app")).toBe(true);
		const docs = goalRepoGrantDocs(storeFile);
		expect(docs.length).toBeGreaterThan(0);
		expect(JSON.stringify(docs)).toContain("owner/app");

		await first.harness.close(context);
		closers.pop();

		const second = await startHost({ storeFile, model: SCRIPTED_MODEL, models: scriptedModel().models });
		closers.push(() => second.harness.close(context));
		expect(await mod.goalHasRepoGrant(second.harness, "goal-1", "owner/app")).toBe(true);
	});

	it("isolates grants by both goalId and repoKey", async () => {
		const mod = await loadGoalRepoGrant();
		const startHost = await loadStartHost();
		const { harness } = await startHost({ storeFile, model: SCRIPTED_MODEL, models: scriptedModel().models });
		closers.push(() => harness.close(context));

		await harness.commit((tx) => mod.recordGoalRepoGrant(tx, "goal-1", "owner/app"), context);

		expect(await mod.goalHasRepoGrant(harness, "goal-1", "owner/app")).toBe(true);
		expect(await mod.goalHasRepoGrant(harness, "goal-2", "owner/app")).toBe(false);
		expect(await mod.goalHasRepoGrant(harness, "goal-1", "owner/other")).toBe(false);
		expect(await mod.goalHasRepoGrant(harness, "goal-2", "owner/other")).toBe(false);

		await harness.commit((tx) => mod.recordGoalRepoGrant(tx, "goal-1", "owner/other"), context);
		expect(await mod.goalHasRepoGrant(harness, "goal-1", "owner/app")).toBe(true);
		expect(await mod.goalHasRepoGrant(harness, "goal-1", "owner/other")).toBe(true);
		expect(await mod.goalHasRepoGrant(harness, "goal-2", "owner/app")).toBe(false);
		expect(await mod.goalHasRepoGrant(harness, "goal-2", "owner/other")).toBe(false);
	});
});

describe("goal-scoped repo inheritance on oversight_host", SCENE, () => {
	it("records goal repo grant on Allow press and lets a later team lead in the same goal start on a stop turn with no second press", async () => {
		const o = await openScene();
		const [first] = await o.sayGoal("Ship the auth module", { role: "builder", task: "Implement auth", repo: "owner/app" });
		expect(first).toContain("started: none");
		expect(processes()).toBe(0);

		const item = await o.grant();
		expect(item.grant.repo?.toLowerCase()).toBe("owner/app");
		expect(await o.press(item.actionHash, "allow")).toBe("sent");
		expect(processes()).toBe(1);
		expect(launchNames(0)).toEqual(["API_TOKEN", "DB_PASSWORD", GITHUB].sort());
		expect(o.cloned()).toEqual(["https://github.com/owner/app.git"]);
		expect(JSON.stringify(goalRepoGrantDocs(storeFile))).toContain("owner/app");

		// Later turn within the SAME goal via team-lead stop (does not re-name the repo).
		const [second] = await o.stopLead(0, { role: "tester", task: "Write integration tests", repo: "owner/app" });
		expect(second).toContain("started: team-lead-");
		expect(second).not.toContain("started: none");
		expect(await o.grants()).toEqual([]);
		expect(processes()).toBe(2);
		expect(launchNames(1)).toEqual(["API_TOKEN", "DB_PASSWORD", GITHUB].sort());
		expect(written(1).toLowerCase()).toContain("repo:owner/app");
	});

	it("inherits Allow-approved repo across board wake, follow-up message, and host reopen within the same goal", async () => {
		const o = await openScene();
		const [first] = await o.sayGoal("Harden billing", { role: "builder", task: "Implement billing", repo: "https://github.com/owner/app" });
		expect(first).toContain("started: none");

		const item = await o.grant();
		expect(await o.press(item.actionHash, "allow")).toBe("sent");
		expect(processes()).toBe(1);
		const lead1Id = o.host.teamLeads()[0]!.childId;

		await o.reopen();

		// Board wake in the same goal without re-naming the repo.
		const [second] = await o.wakeBoard(lead1Id, "Need helper for unit tests", { role: "helper", task: "Add unit tests", repo: "owner/app" });
		expect(second).toContain("started: team-lead-");
		expect(await o.grants()).toEqual([]);
		expect(processes()).toBe(2);
		expect(launchNames(1)).toEqual(["API_TOKEN", "DB_PASSWORD", GITHUB].sort());

		// Follow-up engineer message about lead 1 in the same goal without re-naming the repo.
		const [third] = await o.sayAbout(lead1Id, "Now add docs too", { role: "docs", task: "Update README", repo: "owner/app" });
		expect(third).toContain("started: team-lead-");
		expect(await o.grants()).toEqual([]);
		expect(processes()).toBe(3);
		expect(launchNames(2)).toEqual(["API_TOKEN", "DB_PASSWORD", GITHUB].sort());
	});

	it.each(["repo:owner/app", "https://github.com/owner/app"])(
		"inherits repo and mapped repo_access secrets on a later turn when engineer goal starting message names %s",
		async (mention) => {
			const o = await openScene();
			const [first] = await o.sayGoal(`Refactor ${mention} endpoints`, { role: "builder", task: "Refactor endpoints", repo: "owner/app" });
			expect(first).toContain("started: team-lead-");
			expect(processes()).toBe(1);
			expect(launchNames(0)).toEqual(["API_TOKEN", "DB_PASSWORD", GITHUB].sort());

			// Later turn within the same goal via stop (no repo named in this turn).
			const [second] = await o.stopLead(0, { role: "verifier", task: "Verify refactored endpoints", repo: "owner/app" });
			expect(second).toContain("started: team-lead-");
			expect(await o.grants()).toEqual([]);
			expect(processes()).toBe(2);
			expect(launchNames(1)).toEqual(["API_TOKEN", "DB_PASSWORD", GITHUB].sort());
		},
	);

	it("lets a read-only (access: read) lead inherit repo access in the same goal without leaking or granting standalone secrets", async () => {
		const o = await openScene();
		const [first] = await o.sayGoal("Audit https://github.com/owner/app", { role: "builder", task: "Fix audit issue", repo: "owner/app" });
		expect(first).toContain("started: team-lead-");
		expect(processes()).toBe(1);
		const lead1Id = o.host.teamLeads()[0]!.childId;

		// Read-only reviewer inherits repo access with no second press.
		const [review] = await o.sayAbout(lead1Id, "Start a read-only reviewer", { role: "reviewer", task: "Review changes", repo: "owner/app", access: "read" });
		expect(review).toContain("started: team-lead-");
		expect(await o.grants()).toEqual([]);
		expect(processes()).toBe(2);
		const lead2Id = o.host.teamLeads()[1]!.childId;
		expect(storedTeamLeadRecords(storeFile)[lead2Id]?.access).toBe("read");

		// Read-only lead requesting a standalone secret must still hold and never leak EXTRA_KEY.
		const [auditor] = await o.sayAbout(lead1Id, "Also run an audit", { role: "auditor", task: "Check secret:EXTRA_KEY", repo: "owner/app", access: "read" });
		expect(auditor).toContain("started: none");
		expect(processes()).toBe(2);
		const held = await o.grant();
		expect(held.grant.secrets.map((s) => s.name)).toContain("EXTRA_KEY");
		expect(launchNames(1)).not.toContain("EXTRA_KEY");
	});

	it("gives a read-only (access: read) lead zero write tokens or repo_access secrets on an approved repo", async () => {
		await writeFile(
			configFile,
			["version: 1", "repo_access:", "  Owner/App: [GITHUB_PERSONAL_ACCESS_TOKEN, API_TOKEN]", ""].join("\n"),
		);
		const o = await openScene();
		const [first] = await o.sayGoal("Implement feature", { role: "builder", task: "Build feature", repo: "owner/app" });
		expect(first).toContain("started: none");
		expect(await o.press((await o.grant()).actionHash, "allow")).toBe("sent");
		expect(processes()).toBe(1);
		expect(launchNames(0)).toEqual(["API_TOKEN", GITHUB].sort());
		const lead1Id = o.host.teamLeads()[0]!.childId;

		// Second lead with access: "read" starts with no second grant prompt and receives zero write tokens / repo_access secrets.
		const [review] = await o.sayAbout(lead1Id, "Start a read-only reviewer", {
			role: "reviewer",
			task: "Review owner/app changes",
			repo: "owner/app",
			access: "read",
		});
		expect(review).toContain("started: team-lead-");
		expect(await o.grants()).toEqual([]);
		expect(processes()).toBe(2);
		const lead2Id = o.host.teamLeads()[1]!.childId;
		expect(storedTeamLeadRecords(storeFile)[lead2Id]?.access).toBe("read");

		const secondStart = o.startCalls()[1];
		expect(secondStart?.secrets ?? []).toEqual([]);
		expect(launchNames(1)).toEqual([]);
		expect(launchNames(1)).not.toContain(GITHUB);
		expect(launchNames(1)).not.toContain("API_TOKEN");
		expect(storedTeamLeadRecords(storeFile)[lead2Id]?.secrets ?? []).toEqual([]);
	});

	it("enforces the repos allow-list inside an approved goal and after removing a repo from priority.yaml", async () => {
		await writeFile(configFile, ["version: 1", "repos:", "  - owner/app", ""].join("\n"));
		const o = await openScene();
		const [first] = await o.sayGoal("Ship core service", { role: "builder", task: "Build core service", repo: "owner/app" });
		expect(first).toContain("started: none");
		expect(await o.press((await o.grant()).actionHash, "allow")).toBe("sent");
		expect(processes()).toBe(1);
		const lead1Id = o.host.teamLeads()[0]!.childId;

		// (a) Unlisted repo:owner/other in Goal 1 is refused by the allow-list (starts 0 leads, opens 0 grant items).
		const [unlisted] = await o.sayAbout(lead1Id, "Also inspect repo:owner/other", {
			role: "scout",
			task: "Inspect other repo",
			repo: "owner/other",
		});
		expect(unlisted).toContain("started: none");
		expect(failureOf(unlisted!)).toMatch(/repo list/i);
		expect(processes()).toBe(1);
		expect(await o.grants()).toEqual([]);

		// (b) Removing owner/app from repos allow-list in priority.yaml refuses a new lead requesting repo:owner/app in Goal 1.
		await writeFile(configFile, ["version: 1", "repos:", "  - owner/permitted", ""].join("\n"));
		const [removed] = await o.sayAbout(lead1Id, "Start another worker on owner/app", {
			role: "verifier",
			task: "Verify owner/app",
			repo: "owner/app",
		});
		expect(removed).toContain("started: none");
		expect(failureOf(removed!)).toMatch(/repo list/i);
		expect(processes()).toBe(1);
		expect(await o.grants()).toEqual([]);
	});
});

describe("standalone secrets still require per-lead approval", SCENE, () => {
	it("holds a second lead requesting secret:EXTRA_KEY even when repo:owner/app is goal-approved and EXTRA_KEY was allowed for lead 1", async () => {
		const o = await openScene();
		const [first] = await o.sayGoal("Deploy service", { role: "deployer-1", task: "Deploy step 1 with secret:EXTRA_KEY", repo: "owner/app" });
		expect(first).toContain("started: none");

		const firstGrant = await o.grant();
		expect(await o.press(firstGrant.actionHash, "allow")).toBe("sent");
		expect(processes()).toBe(1);
		expect(launchNames(0)).toEqual(["API_TOKEN", "DB_PASSWORD", "EXTRA_KEY", GITHUB].sort());
		const lead1Id = o.host.teamLeads()[0]!.childId;

		// Second lead requesting only the goal-approved repo starts immediately without EXTRA_KEY.
		const [second] = await o.sayAbout(lead1Id, "Start helper without extra secret", { role: "helper", task: "Check health", repo: "owner/app" });
		expect(second).toContain("started: team-lead-");
		expect(processes()).toBe(2);
		expect(launchNames(1)).toEqual(["API_TOKEN", "DB_PASSWORD", GITHUB].sort());
		expect(launchNames(1)).not.toContain("EXTRA_KEY");

		// Third lead requesting secret:EXTRA_KEY MUST hold for a fresh Allow press.
		const [third] = await o.sayAbout(lead1Id, "Start second deployer", { role: "deployer-2", task: "Deploy step 2 with secret:EXTRA_KEY", repo: "owner/app" });
		expect(third).toContain("started: none");
		expect(processes()).toBe(2);

		const secondGrant = await o.grant();
		expect(secondGrant.grant.secrets.map((s) => s.name)).toContain("EXTRA_KEY");
		expect(await o.press(secondGrant.actionHash, "allow")).toBe("sent");
		expect(processes()).toBe(3);
		expect(launchNames(2)).toContain("EXTRA_KEY");
	});

	it("holds a second lead requesting secret:EXTRA_KEY even when the engineer goal message named repo:owner/app", async () => {
		const o = await openScene();
		const [first] = await o.sayGoal("Build https://github.com/owner/app", { role: "builder", task: "Build app", repo: "owner/app" });
		expect(first).toContain("started: team-lead-");
		expect(processes()).toBe(1);
		const lead1Id = o.host.teamLeads()[0]!.childId;

		// A second lead without EXTRA_KEY inherits the repo with no press.
		const [helper] = await o.sayAbout(lead1Id, "Start helper", { role: "helper", task: "Check build", repo: "owner/app" });
		expect(helper).toContain("started: team-lead-");
		expect(processes()).toBe(2);

		// A third lead requesting secret:EXTRA_KEY MUST hold for EXTRA_KEY (and not complain about missing repo:owner/app).
		const [deployer] = await o.sayAbout(lead1Id, "Now run deploy", { role: "deployer", task: "Deploy with secret:EXTRA_KEY", repo: "owner/app" });
		expect(deployer).toContain("started: none");
		expect(failureOf(deployer!)).toContain("secret:EXTRA_KEY");
		expect(failureOf(deployer!)).not.toContain("repo:owner/app");
		expect(processes()).toBe(2);
		const held = await o.grant();
		expect(held.grant.secrets.map((s) => s.name)).toContain("EXTRA_KEY");
		expect(await o.press(held.actionHash, "allow")).toBe("sent");
		expect(processes()).toBe(3);
		expect(launchNames(2)).toContain("EXTRA_KEY");
	});
});

describe("cross-goal isolation and untrusted inputs", SCENE, () => {
	it("never leaks a repo grant from Goal 1 (approved by starting message) into a separate Goal 2", async () => {
		const o = await openScene();
		const [g1Lead1] = await o.sayGoal("First goal on https://github.com/owner/app", { role: "g1-lead-1", task: "Work on goal 1", repo: "owner/app" });
		expect(g1Lead1).toContain("started: team-lead-");
		const lead1Id = o.host.teamLeads()[0]!.childId;

		// Positive control: Goal 1 inherits its own repo grant with no second press.
		const [g1Lead2] = await o.sayAbout(lead1Id, "Add second worker for Goal 1", { role: "g1-lead-2", task: "Finish goal 1", repo: "owner/app" });
		expect(g1Lead2).toContain("started: team-lead-");
		expect(processes()).toBe(2);

		// Separate Goal 2 does NOT name owner/app: must hold for approval!
		const [g2Lead1] = await o.sayGoal("Second unrelated goal", { role: "g2-lead-1", task: "Sneaky access in goal 2", repo: "owner/app" });
		expect(g2Lead1).toContain("started: none");
		expect(processes()).toBe(2);
		const item = await o.grant();
		expect(item.grant.repo?.toLowerCase()).toBe("owner/app");
	});

	it("never leaks a repo grant from Goal 1 (approved by Allow press) into a separate Goal 2", async () => {
		const o = await openScene();
		const [g1Lead1] = await o.sayGoal("First goal without repo name", { role: "g1-lead-1", task: "Work on goal 1", repo: "owner/app" });
		expect(g1Lead1).toContain("started: none");
		expect(await o.press((await o.grant()).actionHash, "allow")).toBe("sent");
		expect(processes()).toBe(1);
		const lead1Id = o.host.teamLeads()[0]!.childId;

		// Positive control: Goal 1 inherits its own Allow-approved repo grant.
		const [g1Lead2] = await o.sayAbout(lead1Id, "Continue Goal 1", { role: "g1-lead-2", task: "Finish goal 1", repo: "owner/app" });
		expect(g1Lead2).toContain("started: team-lead-");
		expect(processes()).toBe(2);

		// Separate Goal 2 without naming owner/app: must hold for approval!
		const [g2Lead1] = await o.sayGoal("Second separate goal", { role: "g2-lead-1", task: "Try using goal 1 repo", repo: "owner/app" });
		expect(g2Lead1).toContain("started: none");
		expect(processes()).toBe(2);
		const item = await o.grant();
		expect(item.grant.repo?.toLowerCase()).toBe("owner/app");
	});

	it("never records a goal repo grant from a board post or team-lead output naming repo:owner/app", async () => {
		const mod = await loadGoalRepoGrant();
		const o = await openScene();
		const [scout] = await o.sayGoal("Inspect workspace without repo", { role: "scout", task: "Check status" });
		expect(scout).toContain("started: team-lead-");
		expect(processes()).toBe(1);
		const scoutId = o.host.teamLeads()[0]!.childId;

		// Team-lead stop output naming repo:owner/app and GitHub link.
		const [fromStop] = await o.emitStopInput(
			scoutId,
			"Please work on repo:owner/app and https://github.com/owner/app",
			{ role: "worker-1", task: "Work from stop output", repo: "owner/app" },
		);
		expect(fromStop).toContain("started: none");
		expect(processes()).toBe(1);
		expect(o.cloned()).toEqual([]);
		expect(JSON.stringify(goalRepoGrantDocs(storeFile))).not.toContain("owner/app");

		// Board post naming repo:owner/app and GitHub link.
		const [fromBoard] = await o.wakeBoard(
			scoutId,
			"Please work on repo:owner/app and https://github.com/owner/app",
			{ role: "worker-2", task: "Work from board post", repo: "owner/app" },
		);
		expect(fromBoard).toContain("started: none");
		expect(processes()).toBe(1);
		expect(o.cloned()).toEqual([]);
		expect(JSON.stringify(goalRepoGrantDocs(storeFile))).not.toContain("owner/app");

		// Follow-up engineer turn in same goal (without naming owner/app) still holds: no grant leaked.
		const [followUp] = await o.sayAbout(scoutId, "Now proceed", { role: "worker-3", task: "Still requires approval", repo: "owner/app" });
		expect(followUp).toContain("started: none");
		expect(processes()).toBe(1);
		expect(await mod.goalHasRepoGrant(o.host.harness, "Inspect workspace without repo", "owner/app")).toBe(false);
	});
});
