import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { takeDownTeamLead } from "../goal_delivery/take_down_tool.ts";
import { createRedactor } from "../secret_sharing/secret_redaction.ts";
import { startOversightHost } from "../team_lead_oversight/oversight_host.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeRoute, type OversightHostOptions } from "../test_support/oversight_modules.ts";
import { LEAF_ID, SESSION_TEXT } from "../test_support/pi_session_file.ts";
import { READ_OUTPUT } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL, scriptedModel } from "../test_support/scripted_model.ts";
import { sessionReadOf } from "../test_support/session_read_argv.ts";
import { CHILD_ID, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import { context, isIdle, waitUntil } from "../test_support/transcript_reader.ts";
import { waitingWorkReport } from "../waiting_work_report/waiting_work_report.ts";
import type { GitResult } from "./repo_mirror.ts";

// Slice 12, "The host pushes the commits of a team lead" (epic ensemble-shapes/S4).
// Tests `pushLeadBranch` in `repo_workspace/git_sync.ts` against real temporary bare git remotes + clones,
// secret-scanned pushes, main/defaultBranch refusal, and host stop / take-down wiring with attention items.

const execFileAsync = promisify(execFile);
const TIMEOUT = 30_000;
const NOW = 1_700_000_000_000;
const IDENTITY = {
	GIT_AUTHOR_NAME: "Test",
	GIT_AUTHOR_EMAIL: "test@example.test",
	GIT_COMMITTER_NAME: "Test",
	GIT_COMMITTER_EMAIL: "test@example.test",
};

type SecretFinding = { file: string; kind: string };
type PushOutcome =
	| { state: "pushed"; branch: string; commits: number }
	| { state: "nothing" }
	| { state: "blocked-secret"; findings: SecretFinding[] }
	| { state: "refused-main"; branch: string };
type GitRunWithEnv = (args: string[], o?: { cwd?: string; env?: Record<string, string> }) => Promise<GitResult>;
type PushLeadBranch = (o: {
	git: GitRunWithEnv;
	childId: string;
	defaultBranch: string;
	scan: (diffText: string) => SecretFinding[];
}) => Promise<PushOutcome>;
type ScanCommitDiff = (diffText: string, knownSecrets: readonly string[]) => SecretFinding[];

const GIT_SYNC_SPECIFIER = "./git_sync.ts";
const SECRET_SCAN_SPECIFIER = "./secret_scan.ts";

async function loadPushLeadBranch(): Promise<PushLeadBranch> {
	// Dynamic variable specifier keeps vitest collection clean and fails strictly on assertions before Slice 12 exists.
	const mod = (await import(/* @vite-ignore */ GIT_SYNC_SPECIFIER).catch(() => null)) as { pushLeadBranch?: PushLeadBranch } | null;
	expect(mod, "repo_workspace/git_sync.ts must exist").not.toBeNull();
	expect(typeof mod!.pushLeadBranch, "git_sync.ts must export pushLeadBranch").toBe("function");
	return mod!.pushLeadBranch!;
}

async function loadScanCommitDiff(): Promise<ScanCommitDiff> {
	const mod = (await import(/* @vite-ignore */ SECRET_SCAN_SPECIFIER).catch(() => null)) as { scanCommitDiff?: ScanCommitDiff } | null;
	expect(mod, "repo_workspace/secret_scan.ts must exist").not.toBeNull();
	expect(typeof mod!.scanCommitDiff, "secret_scan.ts must export scanCommitDiff").toBe("function");
	return mod!.scanCommitDiff!;
}

let dir: string;
const openHarnesses: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "git-sync-push-"));
});

afterEach(async () => {
	for (const harness of openHarnesses.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

async function captureGit(args: string[], o: { cwd?: string; env?: NodeJS.ProcessEnv } = {}): Promise<GitResult> {
	try {
		const { stdout, stderr } = await execFileAsync("git", args, {
			cwd: o.cwd,
			env: o.env ?? { ...process.env, ...IDENTITY },
			encoding: "utf8",
		});
		return { code: 0, stdout, stderr };
	} catch (error) {
		const failed = error as { code?: unknown; stdout?: string; stderr?: string };
		return {
			code: typeof failed.code === "number" ? failed.code : 1,
			stdout: failed.stdout ?? "",
			stderr: failed.stderr ?? "",
		};
	}
}

function repoGit(workDir: string): GitRunWithEnv {
	return (args, o) =>
		captureGit(args, {
			cwd: o?.cwd ?? workDir,
			env: { ...process.env, ...IDENTITY, ...o?.env },
		});
}

function gitSync(cwd: string, args: string[]): string {
	return execFileSync("git", ["-C", cwd, ...args], {
		env: { ...process.env, ...IDENTITY },
		encoding: "utf8",
	});
}

function lsRemoteRef(remoteDir: string, ref: string): string | null {
	const out = execFileSync("git", ["ls-remote", remoteDir, ref], {
		env: { ...process.env, ...IDENTITY },
		encoding: "utf8",
	}).trim();
	if (out === "") return null;
	return out.split(/\s+/)[0] ?? null;
}

function createRemoteAndClone(name: string, opts: { defaultBranch?: string; childBranch?: string } = {}) {
	const defaultBranch = opts.defaultBranch ?? "main";
	const childBranch = opts.childBranch ?? "pl/team-lead-1";
	const base = join(dir, name);
	const seedDir = join(base, "seed");
	const remoteDir = join(base, "remote.git");
	const workDir = join(base, "work");

	mkdirSync(base, { recursive: true });
	execFileSync("git", ["init", "-q", "-b", defaultBranch, seedDir], { env: { ...process.env, ...IDENTITY } });
	writeFileSync(join(seedDir, "README.md"), "base repo\n", "utf8");
	gitSync(seedDir, ["add", "README.md"]);
	gitSync(seedDir, ["commit", "-q", "-m", "initial commit"]);

	execFileSync("git", ["clone", "-q", "--bare", seedDir, remoteDir], { env: { ...process.env, ...IDENTITY } });
	gitSync(remoteDir, ["symbolic-ref", "HEAD", `refs/heads/${defaultBranch}`]);

	execFileSync("git", ["clone", "-q", remoteDir, workDir], { env: { ...process.env, ...IDENTITY } });
	gitSync(workDir, ["checkout", "-q", "-b", childBranch]);

	const initialMainSha = gitSync(workDir, ["rev-parse", "HEAD"]).trim();
	return { remoteDir, workDir, defaultBranch, childBranch, initialMainSha };
}

function commitFiles(workDir: string, message: string, files: Record<string, string>): string {
	for (const [file, content] of Object.entries(files)) {
		const full = join(workDir, file);
		mkdirSync(dirname(full), { recursive: true });
		writeFileSync(full, content, "utf8");
		gitSync(workDir, ["add", file]);
	}
	gitSync(workDir, ["commit", "-q", "-m", message]);
	return gitSync(workDir, ["rev-parse", "HEAD"]).trim();
}

describe("pushLeadBranch unit contract with real bare git remotes", () => {
	it("pushes clean unpushed commits to refs/heads/pl/<childId> and returns exact commit count and SHA", { timeout: TIMEOUT }, async () => {
		const pushLeadBranch = await loadPushLeadBranch();
		const { remoteDir, workDir, defaultBranch } = createRemoteAndClone("clean-push", { childBranch: "pl/lead-1" });

		commitFiles(workDir, "first feature commit", { "src/a.ts": "export const a = 1;\n" });
		const secondSha = commitFiles(workDir, "second feature commit", { "src/b.ts": "export const b = 2;\n" });

		const firstPush = await pushLeadBranch({
			git: repoGit(workDir),
			childId: "lead-1",
			defaultBranch,
			scan: () => [],
		});

		expect(firstPush).toEqual({ state: "pushed", branch: "pl/lead-1", commits: 2 });
		expect(lsRemoteRef(remoteDir, "refs/heads/pl/lead-1")).toBe(secondSha);

		// Incremental commit pushes only the new unpushed commit.
		const thirdSha = commitFiles(workDir, "third feature commit", { "src/c.ts": "export const c = 3;\n" });
		const secondPush = await pushLeadBranch({
			git: repoGit(workDir),
			childId: "lead-1",
			defaultBranch,
			scan: () => [],
		});

		expect(secondPush).toEqual({ state: "pushed", branch: "pl/lead-1", commits: 1 });
		expect(lsRemoteRef(remoteDir, "refs/heads/pl/lead-1")).toBe(thirdSha);
	});

	it("returns { state: 'nothing' } when HEAD has no unpushed commits relative to defaultBranch or origin/pl/<childId>", { timeout: TIMEOUT }, async () => {
		const pushLeadBranch = await loadPushLeadBranch();
		const { remoteDir, workDir, defaultBranch, initialMainSha } = createRemoteAndClone("nothing-push", { childBranch: "pl/lead-idle" });

		const atBase = await pushLeadBranch({
			git: repoGit(workDir),
			childId: "lead-idle",
			defaultBranch,
			scan: () => [],
		});
		expect(atBase).toEqual({ state: "nothing" });
		expect(lsRemoteRef(remoteDir, "refs/heads/pl/lead-idle")).toBeNull();
		expect(lsRemoteRef(remoteDir, `refs/heads/${defaultBranch}`)).toBe(initialMainSha);

		const pushedSha = commitFiles(workDir, "one commit", { "src/work.ts": "export const x = 1;\n" });
		expect(
			await pushLeadBranch({
				git: repoGit(workDir),
				childId: "lead-idle",
				defaultBranch,
				scan: () => [],
			}),
		).toEqual({ state: "pushed", branch: "pl/lead-idle", commits: 1 });

		const afterPush = await pushLeadBranch({
			git: repoGit(workDir),
			childId: "lead-idle",
			defaultBranch,
			scan: () => [],
		});
		expect(afterPush).toEqual({ state: "nothing" });
		expect(lsRemoteRef(remoteDir, "refs/heads/pl/lead-idle")).toBe(pushedSha);
	});

	it.each([
		["main", "../main", "main"],
		["master", "../master", "main"],
		["defaultBranch (trunk)", "../trunk", "trunk"],
	])("refuses any push whose target branch resolves to %s without touching origin", { timeout: TIMEOUT }, async (_label, badChildId, defaultBranch) => {
		const pushLeadBranch = await loadPushLeadBranch();
		const { remoteDir, workDir, initialMainSha } = createRemoteAndClone(`refuse-${defaultBranch}`, {
			defaultBranch,
			childBranch: "pl/lead-refused",
		});

		commitFiles(workDir, "attempted commit", { "src/feature.ts": "export const ok = true;\n" });

		const outcome = await pushLeadBranch({
			git: repoGit(workDir),
			childId: badChildId,
			defaultBranch,
			scan: () => [],
		});

		expect(outcome.state).toBe("refused-main");
		if (outcome.state === "refused-main") {
			expect(["main", "master", defaultBranch]).toContain(outcome.branch);
		}
		expect(lsRemoteRef(remoteDir, `refs/heads/${defaultBranch}`)).toBe(initialMainSha);
		expect(lsRemoteRef(remoteDir, "refs/heads/main")).toBe(defaultBranch === "main" ? initialMainSha : null);
		expect(lsRemoteRef(remoteDir, "refs/heads/master")).toBeNull();
	});

	it("blocks push and transfers zero objects when an unpushed commit contains a learned vault secret", { timeout: TIMEOUT }, async () => {
		const pushLeadBranch = await loadPushLeadBranch();
		const scanCommitDiff = await loadScanCommitDiff();
		const vaultSecret = "vault-secret-live-99887766";
		const { remoteDir, workDir, defaultBranch } = createRemoteAndClone("blocked-vault", { childBranch: "pl/lead-sec" });

		commitFiles(workDir, "leak vault secret", {
			"src/secrets.ts": `export const token = "${vaultSecret}";\n`,
		});

		const outcome = await pushLeadBranch({
			git: repoGit(workDir),
			childId: "lead-sec",
			defaultBranch,
			scan: (diffText) => scanCommitDiff(diffText, [vaultSecret]),
		});

		expect(outcome.state).toBe("blocked-secret");
		if (outcome.state === "blocked-secret") {
			expect(outcome.findings.length).toBeGreaterThanOrEqual(1);
			expect(outcome.findings[0]).toEqual({ file: "src/secrets.ts", kind: expect.any(String) });
			expect(outcome.findings[0]!.kind.trim().length).toBeGreaterThan(0);
		}
		expect(JSON.stringify(outcome)).not.toContain(vaultSecret);
		expect(lsRemoteRef(remoteDir, "refs/heads/pl/lead-sec")).toBeNull();
	});

	it.each([
		["GitHub ghp_ token", "ghp_1234567890abcdefghijklmnopqrstuvwxyz"],
		["OpenAI sk- token", "sk-proj-abc1234567890xyz987654"],
		["AWS AKIA token", "AKIAIOSFODNN7EXAMPLE"],
	])("blocks push and leaves previous remote SHA untouched when a commit contains a %s", { timeout: TIMEOUT }, async (_label, token) => {
		const pushLeadBranch = await loadPushLeadBranch();
		const scanCommitDiff = await loadScanCommitDiff();
		const { remoteDir, workDir, defaultBranch } = createRemoteAndClone("blocked-pattern", { childBranch: "pl/lead-pat" });

		// First push a clean commit so the remote branch already exists at a known SHA.
		const cleanSha = commitFiles(workDir, "clean baseline", { "src/clean.ts": "export const clean = 1;\n" });
		expect(
			await pushLeadBranch({
				git: repoGit(workDir),
				childId: "lead-pat",
				defaultBranch,
				scan: (diffText) => scanCommitDiff(diffText, []),
			}),
		).toEqual({ state: "pushed", branch: "pl/lead-pat", commits: 1 });

		// Next commit leaks a token pattern, followed by another clean commit.
		commitFiles(workDir, "commit with leaked token", { "src/leaked.ts": `export const key = "${token}";\n` });
		commitFiles(workDir, "later clean commit", { "src/after.ts": "export const ok = true;\n" });

		const blocked = await pushLeadBranch({
			git: repoGit(workDir),
			childId: "lead-pat",
			defaultBranch,
			scan: (diffText) => scanCommitDiff(diffText, []),
		});

		expect(blocked.state).toBe("blocked-secret");
		if (blocked.state === "blocked-secret") {
			expect(blocked.findings.some((f) => f.file === "src/leaked.ts" && f.kind.trim().length > 0)).toBe(true);
		}
		expect(JSON.stringify(blocked)).not.toContain(token);
		// Zero objects pushed: remote branch stays at the earlier clean SHA.
		expect(lsRemoteRef(remoteDir, "refs/heads/pl/lead-pat")).toBe(cleanSha);
	});
});

describe("host integration: automatic guarded push on stop and take-down", () => {
	const VAULT_DIR = "/fake/vault";
	const ENV_FILE = "/fake/.env";
	const VAULT_SECRET_NAME = "DEPLOY_API_KEY";
	const VAULT_SECRET_VALUE = "vault-deploy-secret-88442211";
	const ENV_SECRET_VALUE = "env-secret-value-55667788";

	function makeHostPort(sessionState: { text: string; leafId: string }, fallbackCwd: string): ProcessPort {
		return {
			async run(argv, options) {
				if (argv[0] === "ls" && argv[1] === VAULT_DIR) {
					return { exitCode: 0, stdout: `${VAULT_SECRET_NAME}\n`, stderr: "" };
				}
				if (argv[0] === "cat" && argv[1] === `${VAULT_DIR}/${VAULT_SECRET_NAME}`) {
					return { exitCode: 0, stdout: `${VAULT_SECRET_VALUE}\n`, stderr: "" };
				}
				if (argv[0] === "cat" && argv[1] === ENV_FILE) {
					return { exitCode: 0, stdout: `EXTRA_ENV_SECRET=${ENV_SECRET_VALUE}\n`, stderr: "" };
				}
				if (argv[0] === "git") {
					const cwd = options.cwd && options.cwd !== "." ? options.cwd : fallbackCwd;
					const result = await captureGit(argv.slice(1), {
						cwd,
						env: { ...process.env, ...IDENTITY, ...options.env },
					});
					return { exitCode: result.code, stdout: result.stdout, stderr: result.stderr };
				}
				if (argv.includes("priority") && argv.includes("read")) {
					return {
						exitCode: 0,
						stdout: JSON.stringify({ ...READ_OUTPUT, leaf_id: sessionState.leafId }, null, 2),
						stderr: "",
					};
				}
				const file = sessionReadOf(argv);
				if (file !== undefined) {
					if (file === TEAM_LEAD_FILE) return { exitCode: 0, stdout: sessionState.text, stderr: "" };
					return { exitCode: 1, stdout: "", stderr: `${argv[0]}: ${file}: No such file or directory` };
				}
				return { exitCode: 127, stdout: "", stderr: `unsupported command: ${argv.join(" ")}` };
			},
		};
	}

	async function openHostWithRepo(workFolder: string, sessionState: { text: string; leafId: string }) {
		const storeFile = join(dir, `store-${Math.random().toString(36).slice(2)}.sqlite`);
		const fake = fakeRoute();
		const workFolders = new Map<string, string>();
		const stopped = new Set<string>();
		const notifs = await fakeNotifier(storeFile);
		const redactor = createRedactor({ env: {}, keyNames: [] });

		fake.route.workFolder = (childId) => workFolders.get(childId);
		fake.route.running = (childId) => !stopped.has(childId);
		fake.route.stop = async (childId) => {
			stopped.add(childId);
		};

		const host = await startOversightHost({
			storeFile,
			model: SCRIPTED_MODEL,
			models: scriptedModel().models,
			route: fake.route,
			ports: makeHostPort(sessionState, workFolder),
			notifier: notifs.notifier,
			secrets: {
				vaultDir: VAULT_DIR,
				redactor,
				launch: { vaultDir: VAULT_DIR, modelKeyEnv: ["OPENROUTER_API_KEY"], envFile: ENV_FILE },
			},
			now: () => NOW,
		} as OversightHostOptions);
		openHarnesses.push(host.harness);

		const { childId } = await host.startTeamLead("Work on repository task");
		workFolders.set(childId, workFolder);

		return { host, fake, childId, storeFile, notifs };
	}

	it("automatically pushes clean commits on pl/<childId> to the bare remote when a team lead stops", { timeout: TIMEOUT }, async () => {
		const { remoteDir, workDir, initialMainSha } = createRemoteAndClone("host-stop-clean", { childBranch: `pl/${CHILD_ID}` });
		const committedSha = commitFiles(workDir, "clean lead commit", { "src/feature.ts": "export const ready = true;\n" });

		const sessionState = { text: SESSION_TEXT, leafId: LEAF_ID };
		const { host, fake, childId, storeFile, notifs } = await openHostWithRepo(workDir, sessionState);

		await fake.stop(LEAF_ID, childId);
		await waitUntil(() => isIdle(host.harness, host.orchestratorId), (idle) => idle, 5_000);

		expect(lsRemoteRef(remoteDir, `refs/heads/pl/${childId}`)).toBe(committedSha);
		expect(lsRemoteRef(remoteDir, "refs/heads/main")).toBe(initialMainSha);
		expect(waitingWorkReport(storeFile).attention).toEqual([]);
		expect(notifs.sent).toEqual([]);
	});

	it.each([
		["learned vault secret", "src/vault_leak.ts", VAULT_SECRET_VALUE],
		["learned .env secret", "src/env_leak.ts", ENV_SECRET_VALUE],
		["known token pattern", "src/ghp_leak.ts", "ghp_1234567890abcdefghijklmnopqrstuvwxyz"],
	])("aborts push and opens one attention item naming file and secret kind with zero raw secret leakage on stop (%s)", { timeout: TIMEOUT }, async (_label, filePath, secretValue) => {
		const { remoteDir, workDir } = createRemoteAndClone(`host-stop-secret-${filePath.replace(/\W+/g, "-")}`, {
			childBranch: `pl/${CHILD_ID}`,
		});
		commitFiles(workDir, "commit containing secret", {
			[filePath]: `export const leaked = "${secretValue}";\n`,
		});

		const sessionState = { text: SESSION_TEXT, leafId: LEAF_ID };
		const { host, fake, childId, storeFile, notifs } = await openHostWithRepo(workDir, sessionState);

		await fake.stop(LEAF_ID, childId);
		await waitUntil(() => isIdle(host.harness, host.orchestratorId), (idle) => idle, 5_000);

		// Bare remote must receive zero objects on pl/<childId>.
		expect(lsRemoteRef(remoteDir, `refs/heads/pl/${childId}`)).toBeNull();

		const attention = waitingWorkReport(storeFile).attention as { childId?: string; text?: string; reason?: string; kind?: string }[];
		expect(attention, "host must open one attention item when a secret blocks push").toHaveLength(1);
		expect(notifs.sent).toHaveLength(1);

		const item = attention[0]!;
		expect(item.childId).toBe(childId);
		const combined = `${item.text ?? ""}\n${item.reason ?? ""}`;
		expect(combined).toContain(filePath);
		expect(combined.toLowerCase()).toMatch(/secret|token|vault|env|key|credential|pattern/);
		expect(combined).not.toContain(secretValue);
		expect(JSON.stringify(item)).not.toContain(secretValue);
		expect(JSON.stringify(notifs.sent[0])).not.toContain(secretValue);
	});

	it("wires guarded push into takeDownTeamLead: pushes clean commits and aborts secret commits", { timeout: TIMEOUT }, async () => {
		// Clean take-down pushes pl/<childId>.
		const cleanRepo = createRemoteAndClone("host-takedown-clean", { childBranch: `pl/${CHILD_ID}` });
		const cleanSha = commitFiles(cleanRepo.workDir, "ready before takedown", { "src/td.ts": "export const td = 1;\n" });
		const cleanSession = { text: SESSION_TEXT, leafId: LEAF_ID };
		const cleanHost = await openHostWithRepo(cleanRepo.workDir, cleanSession);

		const cleanRes = await takeDownTeamLead(cleanHost.host, cleanHost.childId);
		expect(cleanRes.stopped).toBe(true);
		expect(lsRemoteRef(cleanRepo.remoteDir, `refs/heads/pl/${cleanHost.childId}`)).toBe(cleanSha);

		// Secret-containing commit is NOT pushed on take-down.
		const dirtyRepo = createRemoteAndClone("host-takedown-secret", { childBranch: `pl/${CHILD_ID}` });
		commitFiles(dirtyRepo.workDir, "secret before takedown", {
			"src/td_secret.ts": `export const leaked = "${VAULT_SECRET_VALUE}";\n`,
		});
		const dirtySession = { text: SESSION_TEXT, leafId: LEAF_ID };
		const dirtyHost = await openHostWithRepo(dirtyRepo.workDir, dirtySession);

		const dirtyRes = await takeDownTeamLead(dirtyHost.host, dirtyHost.childId);
		expect(dirtyRes.stopped).toBe(true);
		expect(lsRemoteRef(dirtyRepo.remoteDir, `refs/heads/pl/${dirtyHost.childId}`)).toBeNull();
	});
});
