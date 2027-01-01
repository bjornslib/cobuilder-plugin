import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { takeDownTeamLead } from "../goal_delivery/take_down_tool.ts";
import { createRedactor } from "../secret_sharing/secret_redaction.ts";
import { createRpcTeamLeadRoute } from "../stop_delivery/rpc_team_lead_route.ts";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { startOversightHost, type OversightHostOptions } from "../team_lead_oversight/oversight_host.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { parseBwrap } from "../test_support/bwrap_argv.ts";
import { fakeTeamLeadMachine } from "../test_support/fake_team_lead_machine.ts";
import { GOAL_INTRO, goalModel } from "../test_support/goal_model.ts";
import { READ_OUTPUT } from "../test_support/process_port.ts";
import { openSandboxFixture, type SandboxFixture } from "../test_support/sandbox_launch_fixture.ts";
import { SCRIPTED_MODEL, scriptedModel } from "../test_support/scripted_model.ts";
import { loadTeamLeadArgv } from "../test_support/secret_sharing_modules.ts";
import { sessionReadOf } from "../test_support/session_read_argv.ts";
import { loadSandboxArgv } from "../test_support/team_lead_sandbox_modules.ts";
import { context, isIdle, waitUntil } from "../test_support/transcript_reader.ts";
import type { GitResult } from "./repo_mirror.ts";

// Slice 14, "The orchestrator chooses the work folder" (epic ensemble-shapes/S4).
// Contract tests for workspace modes (`own`, `shared-one-writer`, `shared-multi-writer`),
// fixed-commit read-only clones (`access: "read"` + `baseCommit`), zero GitHub token injection,
// read-only sandbox binds (`--ro-bind`), push suppression for non-writers/read-only leads,
// unknown `sharedWith` refusal, and shared-folder writer rules in `agents/team_lead.md`.

const execFileAsync = promisify(execFile);
const TIMEOUT = 40_000;
const NOW = 1_700_000_000_000;
const REPO_REF = "repo:acme/app";
const UPSTREAM = "https://github.com/acme/app.git";
const TOKEN_NAME = "GITHUB_PERSONAL_ACCESS_TOKEN";
const GH_TOKEN_VALUE = "ghp_slice14_workspace_token_9988";
const DEPLOY_KEY_VALUE = "deploy-secret-slice14-1122";
const IDENTITY = {
	GIT_AUTHOR_NAME: "Test",
	GIT_AUTHOR_EMAIL: "test@example.test",
	GIT_COMMITTER_NAME: "Test",
	GIT_COMMITTER_EMAIL: "test@example.test",
};

let dir: string;
let fixture: SandboxFixture;
const openHarnesses: Harness[] = [];

beforeEach(async () => {
	resetOpened();
	dir = await mkdtemp(join(tmpdir(), "workspace-modes-"));
	fixture = await openSandboxFixture();
	await writeFile(join(fixture.vaultDir, TOKEN_NAME), `${GH_TOKEN_VALUE}\n`, { mode: 0o600 });
	await writeFile(join(fixture.vaultDir, "DEPLOY_KEY"), `${DEPLOY_KEY_VALUE}\n`, { mode: 0o600 });
});

afterEach(async () => {
	for (const harness of openHarnesses.splice(0)) await harness.close(context);
	await fixture.close();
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

function gitSync(cwd: string, args: string[]): string {
	return execFileSync("git", ["-C", cwd, ...args], {
		env: { ...process.env, ...IDENTITY },
		encoding: "utf8",
	}).trim();
}

function lsRemoteRef(remoteDir: string, ref: string): string | null {
	const out = execFileSync("git", ["ls-remote", remoteDir, ref], {
		env: { ...process.env, ...IDENTITY },
		encoding: "utf8",
	}).trim();
	if (out === "") return null;
	return out.split(/\s+/)[0] ?? null;
}

function commitFiles(workDir: string, message: string, files: Record<string, string>): string {
	for (const [file, content] of Object.entries(files)) {
		const full = join(workDir, file);
		mkdirSync(dirname(full), { recursive: true });
		writeFileSync(full, content, "utf8");
		gitSync(workDir, ["add", file]);
	}
	gitSync(workDir, ["commit", "-q", "-m", message]);
	return gitSync(workDir, ["rev-parse", "HEAD"]);
}

function createBareRemoteHistory(name: string) {
	const base = join(dir, name);
	const seedDir = join(base, "seed");
	const remoteDir = join(base, "remote.git");

	mkdirSync(base, { recursive: true });
	execFileSync("git", ["init", "-q", "-b", "main", seedDir], { env: { ...process.env, ...IDENTITY } });
	writeFileSync(join(seedDir, "README.md"), "v1\n", "utf8");
	gitSync(seedDir, ["add", "README.md"]);
	gitSync(seedDir, ["commit", "-q", "-m", "older base commit"]);
	const olderSha = gitSync(seedDir, ["rev-parse", "HEAD"]);

	execFileSync("git", ["clone", "-q", "--bare", seedDir, remoteDir], { env: { ...process.env, ...IDENTITY } });
	gitSync(remoteDir, ["symbolic-ref", "HEAD", "refs/heads/main"]);

	writeFileSync(join(seedDir, "later.ts"), "export const v2 = true;\n", "utf8");
	gitSync(seedDir, ["add", "later.ts"]);
	gitSync(seedDir, ["commit", "-q", "-m", "newer commit on main"]);
	gitSync(seedDir, ["push", "-q", remoteDir, "main"]);
	const newerSha = gitSync(seedDir, ["rev-parse", "HEAD"]);

	return { remoteDir, seedDir, olderSha, newerSha };
}

function parseRepoGitLaunch(argv: string[]): { secretNames: string[]; gitArgs: string[] } | null {
	if (argv[0] !== "bash" || argv[3] !== "narrowed-launch" || argv[6] !== "git") return null;
	const secretCount = Number(argv[7]);
	const roCount = Number(argv[12]);
	const rwIndex = 13 + roCount;
	const rwCount = Number(argv[rwIndex]);
	const namesStart = rwIndex + 1 + rwCount + 5;
	return {
		secretNames: argv.slice(namesStart, namesStart + secretCount),
		gitArgs: argv.slice(namesStart + secretCount),
	};
}

function makeRealGitMachine(remoteDir: string, sessionFiles: Map<string, string>) {
	const rewriteEnv = {
		...process.env,
		...IDENTITY,
		GIT_CONFIG_COUNT: "1",
		GIT_CONFIG_KEY_0: `url.${pathToFileURL(remoteDir).href}.insteadOf`,
		GIT_CONFIG_VALUE_0: UPSTREAM,
	};
	const gitCalls: { secretNames: string[]; gitArgs: string[] }[] = [];
	const machine = fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess, false, {
		run: async (argv) => {
			if (argv[0] === "test" && argv[1] === "-e") {
				return { exitCode: existsSync(argv[2] ?? "") ? 0 : 1, stdout: "", stderr: "" };
			}
			if (argv[0] === "mkdir" && argv[1] === "-p") {
				mkdirSync(argv[2]!, { recursive: true });
				return { exitCode: 0, stdout: "", stderr: "" };
			}
			const parsedGit = parseRepoGitLaunch(argv);
			if (parsedGit !== null) {
				gitCalls.push(parsedGit);
				const res = await captureGit(parsedGit.gitArgs, { env: rewriteEnv });
				return { exitCode: res.code, stdout: res.stdout, stderr: res.stderr };
			}
			const readFileTarget = sessionReadOf(argv);
			if (readFileTarget !== undefined && sessionFiles.has(readFileTarget)) {
				return { exitCode: 0, stdout: sessionFiles.get(readFileTarget)!, stderr: "" };
			}
			return undefined;
		},
		makeFolder: async (path) => {
			await mkdir(path, { recursive: true });
		},
	});
	return { machine, gitCalls };
}

function makeHostPorts(sessionFiles: Map<string, string>, leafBySession: Map<string, string>): ProcessPort {
	return {
		async run(argv) {
			if (argv[0] === "ls" && argv[1] === fixture.vaultDir) {
				return { exitCode: 0, stdout: `${TOKEN_NAME}\nDEPLOY_KEY\nSECRET_A\nSECRET_B\n`, stderr: "" };
			}
			if (argv[0] === "cat" && argv[1] === `${fixture.vaultDir}/${TOKEN_NAME}`) {
				return { exitCode: 0, stdout: `${GH_TOKEN_VALUE}\n`, stderr: "" };
			}
			if (argv[0] === "cat" && argv[1] === `${fixture.vaultDir}/DEPLOY_KEY`) {
				return { exitCode: 0, stdout: `${DEPLOY_KEY_VALUE}\n`, stderr: "" };
			}
			if (argv[0] === "cat" && argv[1]?.startsWith(`${fixture.vaultDir}/`)) {
				return { exitCode: 0, stdout: "dummy-secret\n", stderr: "" };
			}
			if (argv[0] === "cat" && argv[1] === fixture.envFile) {
				return { exitCode: 0, stdout: readFileSync(fixture.envFile, "utf8"), stderr: "" };
			}
			if (argv.includes("priority") && argv.includes("read")) {
				const sessionArg = argv.find((arg) => arg.endsWith(".jsonl")) ?? "";
				const leafId = leafBySession.get(sessionArg) ?? "leaf-1";
				return { exitCode: 0, stdout: JSON.stringify({ ...READ_OUTPUT, leaf_id: leafId }, null, 2), stderr: "" };
			}
			const file = sessionReadOf(argv);
			if (file !== undefined) {
				if (sessionFiles.has(file)) return { exitCode: 0, stdout: sessionFiles.get(file)!, stderr: "" };
				if (existsSync(file)) return { exitCode: 0, stdout: readFileSync(file, "utf8"), stderr: "" };
				return { exitCode: 1, stdout: "", stderr: `cat: ${file}: No such file or directory` };
			}
			return { exitCode: 127, stdout: "", stderr: `unsupported command: ${argv.join(" ")}` };
		},
	};
}

function sessionJsonl(sessionId: string, leafId: string, text = "Done.\nGoal: met\nEvidence: ok\nNext step: none\nOpen question: none"): string {
	return [
		JSON.stringify({ type: "session", version: 3, id: sessionId, cwd: fixture.workDir }),
		JSON.stringify({ type: "message", id: leafId, timestamp: new Date(NOW).toISOString(), message: { role: "assistant", content: [{ type: "text", text }] } }),
		"",
	].join("\n");
}

function buildRoute(remoteDir: string, sessionFiles: Map<string, string>) {
	const jobsRoot = join(fixture.dir, "jobs");
	const reposRoot = join(fixture.dir, "repos");
	const { machine, gitCalls } = makeRealGitMachine(remoteDir, sessionFiles);
	const route = createRpcTeamLeadRoute({
		machine,
		codingHarness: fixture.sandboxedLaunchOptions.codingHarness,
		sessionDir: fixture.sessionDir,
		jobsRoot,
		launch: fixture.sandboxedLaunchOptions,
		repos: { reposRoot },
	});
	return { route, jobsRoot, reposRoot, gitCalls };
}

async function openWorkspaceHost(
	remoteDir: string,
	opts: { models?: ReturnType<typeof scriptedModel>["models"]; configFile?: string } = {},
) {
	const sessionFiles = new Map<string, string>();
	const leafBySession = new Map<string, string>();
	const { route, jobsRoot, reposRoot, gitCalls } = buildRoute(remoteDir, sessionFiles);
	const storeFile = join(dir, `store-${Math.random().toString(36).slice(2)}.sqlite`);
	const notifs = await fakeNotifier(storeFile);
	const redactor = createRedactor({ env: {}, keyNames: [] });
	const host = await startOversightHost({
		storeFile,
		...(opts.configFile === undefined ? {} : { configFile: opts.configFile }),
		model: SCRIPTED_MODEL,
		models: opts.models ?? scriptedModel().models,
		route,
		ports: makeHostPorts(sessionFiles, leafBySession),
		notifier: notifs.notifier,
		secrets: {
			vaultDir: fixture.vaultDir,
			redactor,
			launch: fixture.sandboxedLaunchOptions,
		},
		now: () => NOW,
	} as OversightHostOptions);
	openHarnesses.push(host.harness);
	return { host, route, jobsRoot, reposRoot, gitCalls, sessionFiles, leafBySession, storeFile, notifs };
}

function assertNoGithubTokensInArgv(argv: readonly string[], label: string): void {
	const joined = argv.join("\n");
	expect(joined, `${label} must not contain token value`).not.toContain(GH_TOKEN_VALUE);
	if (argv[0] === "bash" && argv[1] === "-c") {
		const secretCount = Number(argv[7] ?? 0);
		const secretNames = argv.slice(8, 8 + secretCount);
		expect(secretNames, `${label} must not pass GITHUB_PERSONAL_ACCESS_TOKEN`).not.toContain(TOKEN_NAME);
		expect(secretNames, `${label} must not pass GH_TOKEN`).not.toContain("GH_TOKEN");
		expect(secretNames, `${label} must not pass GITHUB_TOKEN`).not.toContain("GITHUB_TOKEN");
		return;
	}
	expect(argv, `${label} must not pass GITHUB_PERSONAL_ACCESS_TOKEN`).not.toContain(TOKEN_NAME);
	expect(argv, `${label} must not pass GH_TOKEN`).not.toContain("GH_TOKEN");
	expect(argv, `${label} must not pass GITHUB_TOKEN`).not.toContain("GITHUB_TOKEN");
}

function assertNoGithubTokensInEnv(env: Record<string, string>, label: string): void {
	expect(Object.keys(env), `${label} env must omit GITHUB_PERSONAL_ACCESS_TOKEN`).not.toContain(TOKEN_NAME);
	expect(Object.keys(env), `${label} env must omit GH_TOKEN`).not.toContain("GH_TOKEN");
	expect(Object.keys(env), `${label} env must omit GITHUB_TOKEN`).not.toContain("GITHUB_TOKEN");
	expect(JSON.stringify(env), `${label} env must not contain token value`).not.toContain(GH_TOKEN_VALUE);
}

describe("own vs fixed-commit read-only clone", { timeout: TIMEOUT }, () => {
	it("workspace: own (default and explicit) creates dedicated clones on pl/<childId> with distinct workDir paths", async () => {
		const { remoteDir, newerSha } = createBareRemoteHistory("own-distinct");
		const sessionFiles = new Map<string, string>();
		const { route } = buildRoute(remoteDir, sessionFiles);

		const leadA = await route.start(`Implement part A in ${REPO_REF}`);
		const leadB = await (route.start as (t: string, o?: Record<string, unknown>) => Promise<{ childId: string; sessionFile: string }>)(
			`Implement part B in ${REPO_REF}`,
			{ workspace: "own" },
		);

		const workA = route.workFolder!(leadA.childId)!;
		const workB = route.workFolder!(leadB.childId)!;
		expect(workA).toBeTruthy();
		expect(workB).toBeTruthy();
		expect(workA).not.toBe(workB);

		expect(gitSync(workA, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe(`pl/${leadA.childId}`);
		expect(gitSync(workB, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe(`pl/${leadB.childId}`);
		expect(gitSync(workA, ["rev-parse", "HEAD"])).toBe(newerSha);
		expect(gitSync(workB, ["rev-parse", "HEAD"])).toBe(newerSha);
	});

	it("workspace: own + access: read + baseCommit checks out exact olderSha (detached HEAD), injects zero GitHub tokens, and skips push on stop", async () => {
		const { remoteDir, olderSha, newerSha } = createBareRemoteHistory("read-base-commit");
		expect(olderSha).not.toBe(newerSha);

		const { host, route, sessionFiles, leafBySession } = await openWorkspaceHost(remoteDir);
		const reviewer = await host.startAllowed(`Review changes in ${REPO_REF}`, [], {
			name: "reviewer",
			workspace: "own",
			access: "read",
			baseCommit: olderSha,
		});

		const workDir = route.workFolder!(reviewer.childId)!;
		expect(workDir).toBeTruthy();
		expect(gitSync(workDir, ["rev-parse", "HEAD"]), "read-only clone must be at exact baseCommit, not newer main").toBe(olderSha);
		expect(gitSync(workDir, ["rev-parse", "--abbrev-ref", "HEAD"]), "read-only fixed-commit clone must be detached HEAD").toBe("HEAD");

		// Launch argv and executed sandbox env must hold zero GitHub tokens.
		const openCall = opened.calls[0]!;
		assertNoGithubTokensInArgv(openCall.options.argv, "read-only reviewer argv");
		await fixture.launch(openCall.options.argv as string[]);
		const seen = await fixture.seen();
		expect(seen).not.toBeNull();
		assertNoGithubTokensInEnv(seen!.env, "read-only reviewer process");

		// Even if a local commit exists in workDir, host must skip push on stop and take-down for read-only leads.
		commitFiles(workDir, "stray local commit", { "notes.txt": "should never push\n" });
		const leafId = "leaf-ro-1";
		const { sessionFile } = host.teamLeads().find((l) => l.childId === reviewer.childId)
			? { sessionFile: openCall.options.argv[openCall.options.argv.indexOf("--session") + 1]! }
			: { sessionFile: "" };
		sessionFiles.set(sessionFile, sessionJsonl("s-ro", leafId));
		leafBySession.set(sessionFile, leafId);

		openCall.process.emitStdout(`${JSON.stringify({ type: "agent_start" })}\n`);
		openCall.process.emitStdout(`${JSON.stringify({ type: "agent_settled" })}\n`);
		await waitUntil(() => isIdle(host.harness, host.orchestratorId), (idle) => idle, 5_000);

		expect(lsRemoteRef(remoteDir, `refs/heads/pl/${reviewer.childId}`), "host must skip push on stop for access: read").toBeNull();

		const takingDown = takeDownTeamLead(host, reviewer.childId);
		openCall.process.exit(0);
		await takingDown;
		expect(lsRemoteRef(remoteDir, `refs/heads/pl/${reviewer.childId}`), "host must skip push on take-down for access: read").toBeNull();
	});

	it("workspace: own + access: read without baseCommit checks out detached mirror commit with zero GitHub tokens", async () => {
		const { remoteDir, newerSha } = createBareRemoteHistory("read-no-base");
		const sessionFiles = new Map<string, string>();
		const { route } = buildRoute(remoteDir, sessionFiles);

		const started = await (route.start as (t: string, o?: Record<string, unknown>) => Promise<{ childId: string; secrets?: string[] }>)(
			`Audit ${REPO_REF}`,
			{ workspace: "own", access: "read", secrets: ["DEPLOY_KEY", TOKEN_NAME] },
		);

		const workDir = route.workFolder!(started.childId)!;
		expect(gitSync(workDir, ["rev-parse", "HEAD"])).toBe(newerSha);
		expect(gitSync(workDir, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe("HEAD");
		expect(started.secrets ?? []).not.toContain(TOKEN_NAME);
		assertNoGithubTokensInArgv(opened.calls[0]!.options.argv, "read-only lead without baseCommit");
	});
});

describe("shared-one-writer, shared-multi-writer, and sandbox read-only binds", { timeout: TIMEOUT }, () => {
	it("sandboxArgv and teamLeadArgv mount workDir read-only (--ro-bind) and strip GitHub tokens when readOnlyWorkDir / access: read is set", async () => {
		const sandboxArgv = await loadSandboxArgv();
		const roSandbox = (sandboxArgv as (o: Record<string, unknown>) => string[])({
			workDir: fixture.workDir,
			sessionDir: fixture.sessionDir,
			agentDir: join(fixture.sessionDir, "team-lead-1.agent"),
			readOnly: [fixture.nvmDir, fixture.piInstall],
			inner: ["true"],
			readOnlyWorkDir: true,
		});
		const directFacts = parseBwrap(roSandbox.slice(1));
		expect(directFacts.ro.map((b) => b.src), "sandboxArgv must --ro-bind workDir when readOnlyWorkDir is true").toContain(fixture.workDir);
		expect(directFacts.rw.map((b) => b.src), "sandboxArgv must not --bind workDir read-write when readOnlyWorkDir is true").not.toContain(fixture.workDir);
		expect(directFacts.rw.map((b) => b.src), "sessionDir stays read-write").toContain(fixture.sessionDir);

		const teamLeadArgv = await loadTeamLeadArgv();
		const argv = (teamLeadArgv as (o: Record<string, unknown>) => string[])({
			...fixture.sandboxedLaunchOptions,
			names: ["SECRET_A", TOKEN_NAME],
			sessionFile: fixture.sessionFile,
			workDir: fixture.workDir,
			readOnlyWorkDir: true,
			access: "read",
		});
		assertNoGithubTokensInArgv(argv, "teamLeadArgv with readOnlyWorkDir/access: read");
		await fixture.launch(argv);

		const bwrapCalls = await fixture.bwrapCalls();
		expect(bwrapCalls).toHaveLength(1);
		const launchFacts = parseBwrap(bwrapCalls[0]!);
		expect(launchFacts.ro.map((b) => b.src), "bwrap must --ro-bind workDir for read-only launch").toContain(fixture.workDir);
		expect(launchFacts.rw.map((b) => b.src), "bwrap must not --bind workDir read-write for read-only launch").not.toContain(fixture.workDir);

		const seen = await fixture.seen();
		expect(seen?.env.SECRET_A).toBe("p@ss w$rd \"q\" 'x' end");
		assertNoGithubTokensInEnv(seen!.env, "read-only teamLeadArgv process");
	});

	it("shared-one-writer binds writer workDir (by childId and by name), mounts reader --ro-bind with zero GitHub tokens, and skips push on reader stop", async () => {
		const { remoteDir } = createBareRemoteHistory("shared-one-writer");
		const { host, route, sessionFiles, leafBySession } = await openWorkspaceHost(remoteDir);

		const writer = await host.startAllowed(`Build feature in ${REPO_REF}`, [], {
			name: "writer",
			workspace: "own",
			access: "read-write",
		});
		const writerWorkDir = route.workFolder!(writer.childId)!;
		expect(writerWorkDir).toBeTruthy();

		const readerById = await host.startAllowed(`Review writer work in ${REPO_REF}`, [], {
			name: "reader-by-id",
			workspace: "shared-one-writer",
			sharedWith: writer.childId,
			access: "read",
		});
		const readerByName = await host.startAllowed(`Inspect writer work in ${REPO_REF}`, [], {
			name: "reader-by-name",
			workspace: "shared-one-writer",
			sharedWith: "writer",
			access: "read",
		});

		expect(route.workFolder!(readerById.childId)).toBe(writerWorkDir);
		expect(route.workFolder!(readerByName.childId)).toBe(writerWorkDir);

		// Verify reader's actual bwrap invocation uses --ro-bind on writerWorkDir and passes zero GitHub tokens.
		const readerCall = opened.calls[1]!;
		assertNoGithubTokensInArgv(readerCall.options.argv, "shared-one-writer reader");
		await fixture.launch(readerCall.options.argv as string[]);
		const bwrapCalls = await fixture.bwrapCalls();
		const readerFacts = parseBwrap(bwrapCalls.at(-1)!);
		expect(readerFacts.ro.map((b) => b.src), "reader bwrap must mount shared workDir read-only").toContain(writerWorkDir);
		expect(readerFacts.rw.map((b) => b.src), "reader bwrap must not mount shared workDir read-write").not.toContain(writerWorkDir);
		const seen = await fixture.seen();
		assertNoGithubTokensInEnv(seen!.env, "shared-one-writer reader process");

		// Commit in shared workDir, then stop readerById: host must NOT push pl/<reader> or pl/<writer>.
		gitSync(writerWorkDir, ["remote", "set-url", "origin", remoteDir]);
		const committedSha = commitFiles(writerWorkDir, "writer commit", { "src/shared.ts": "export const s = 1;\n" });
		const readerSession = readerCall.options.argv[readerCall.options.argv.indexOf("--session") + 1]!;
		sessionFiles.set(readerSession, sessionJsonl("s-reader", "leaf-reader-1"));
		leafBySession.set(readerSession, "leaf-reader-1");

		readerCall.process.emitStdout(`${JSON.stringify({ type: "agent_start" })}\n`);
		readerCall.process.emitStdout(`${JSON.stringify({ type: "agent_settled" })}\n`);
		await new Promise((r) => setTimeout(r, 150));
		await waitUntil(() => isIdle(host.harness, host.orchestratorId), (idle) => idle, 5_000);

		expect(lsRemoteRef(remoteDir, `refs/heads/pl/${readerById.childId}`)).toBeNull();
		expect(lsRemoteRef(remoteDir, `refs/heads/pl/${writer.childId}`)).toBeNull();

		// When the writer itself stops, writer pushes pl/<writer>.
		const writerCall = opened.calls[0]!;
		const writerSession = writerCall.options.argv[writerCall.options.argv.indexOf("--session") + 1]!;
		sessionFiles.set(writerSession, sessionJsonl("s-writer", "leaf-writer-1"));
		leafBySession.set(writerSession, "leaf-writer-1");

		writerCall.process.emitStdout(`${JSON.stringify({ type: "agent_start" })}\n`);
		writerCall.process.emitStdout(`${JSON.stringify({ type: "agent_settled" })}\n`);
		await waitUntil(async () => lsRemoteRef(remoteDir, `refs/heads/pl/${writer.childId}`), (sha) => sha === committedSha, 5_000);

		expect(lsRemoteRef(remoteDir, `refs/heads/pl/${writer.childId}`)).toBe(committedSha);
	});

	it("shared-multi-writer binds shared workDir read-write and only the designated primary writer pushes on stop", async () => {
		const { remoteDir } = createBareRemoteHistory("shared-multi-writer");
		const { host, route, sessionFiles, leafBySession } = await openWorkspaceHost(remoteDir);

		const primary = await host.startAllowed(`Lead feature in ${REPO_REF}`, [], {
			name: "primary-writer",
			workspace: "own",
			access: "read-write",
		});
		const sharedDir = route.workFolder!(primary.childId)!;
		expect(sharedDir).toBeTruthy();

		const secondary = await host.startAllowed(`Assist in ${REPO_REF}`, [], {
			name: "secondary-writer",
			workspace: "shared-multi-writer",
			sharedWith: "primary-writer",
			access: "read-write",
		});
		expect(route.workFolder!(secondary.childId)).toBe(sharedDir);

		// Secondary writer mounts sharedDir read-write (--bind).
		const secondaryCall = opened.calls[1]!;
		await fixture.launch(secondaryCall.options.argv as string[]);
		const bwrapCalls = await fixture.bwrapCalls();
		const secondaryFacts = parseBwrap(bwrapCalls.at(-1)!);
		expect(secondaryFacts.rw.map((b) => b.src), "shared-multi-writer secondary must mount workDir read-write").toContain(sharedDir);
		expect(secondaryFacts.ro.map((b) => b.src)).not.toContain(sharedDir);

		// Commit in sharedDir, then stop secondary: host must skip push so two writers never race-push.
		gitSync(sharedDir, ["remote", "set-url", "origin", remoteDir]);
		const committedSha = commitFiles(sharedDir, "shared work", { "src/multi.ts": "export const m = 2;\n" });
		const secondarySession = secondaryCall.options.argv[secondaryCall.options.argv.indexOf("--session") + 1]!;
		sessionFiles.set(secondarySession, sessionJsonl("s-sec", "leaf-sec-1"));
		leafBySession.set(secondarySession, "leaf-sec-1");

		secondaryCall.process.emitStdout(`${JSON.stringify({ type: "agent_start" })}\n`);
		secondaryCall.process.emitStdout(`${JSON.stringify({ type: "agent_settled" })}\n`);
		await new Promise((r) => setTimeout(r, 150));
		await waitUntil(() => isIdle(host.harness, host.orchestratorId), (idle) => idle, 5_000);

		expect(lsRemoteRef(remoteDir, `refs/heads/pl/${secondary.childId}`), "secondary writer stop must not push").toBeNull();
		expect(lsRemoteRef(remoteDir, `refs/heads/pl/${primary.childId}`), "secondary writer stop must not push primary branch").toBeNull();

		// Designated primary writer stop DOES push pl/<primary>.
		const primaryCall = opened.calls[0]!;
		const primarySession = primaryCall.options.argv[primaryCall.options.argv.indexOf("--session") + 1]!;
		sessionFiles.set(primarySession, sessionJsonl("s-pri", "leaf-pri-1"));
		leafBySession.set(primarySession, "leaf-pri-1");

		primaryCall.process.emitStdout(`${JSON.stringify({ type: "agent_start" })}\n`);
		primaryCall.process.emitStdout(`${JSON.stringify({ type: "agent_settled" })}\n`);
		await waitUntil(async () => lsRemoteRef(remoteDir, `refs/heads/pl/${primary.childId}`), (sha) => sha === committedSha, 5_000);

		expect(lsRemoteRef(remoteDir, `refs/heads/pl/${primary.childId}`)).toBe(committedSha);
	});

	it("unknown sharedWith target refuses cleanly at route and host without starting any lead", async () => {
		const { remoteDir } = createBareRemoteHistory("unknown-shared-with");
		const sessionFiles = new Map<string, string>();
		const { route } = buildRoute(remoteDir, sessionFiles);

		// Route-level refusal for both shared-one-writer and shared-multi-writer.
		await expect(
			(route.start as (t: string, o?: Record<string, unknown>) => Promise<unknown>)(
				`Review ${REPO_REF}`,
				{ workspace: "shared-one-writer", sharedWith: "nonexistent-lead", access: "read" },
			),
		).rejects.toThrow();
		await expect(
			(route.start as (t: string, o?: Record<string, unknown>) => Promise<unknown>)(
				`Co-edit ${REPO_REF}`,
				{ workspace: "shared-multi-writer", sharedWith: "missing-id", access: "read-write" },
			),
		).rejects.toThrow();
		expect(opened.calls).toHaveLength(0);

		// Host-level refusal via startAllowed and via start_team_lead tool.
		const model = goalModel({
			onGoal: () => [
				{
					name: "start_team_lead",
					args: {
						role: "reviewer",
						task: `Review ${REPO_REF}`,
						workspace: "shared-one-writer",
						sharedWith: "ghost-writer",
						access: "read",
					},
				},
			],
		});
		const { host } = await openWorkspaceHost(remoteDir, { models: model.models });

		await expect(
			host.startAllowed(`Review ${REPO_REF}`, [], {
				name: "bad-reader",
				workspace: "shared-one-writer",
				sharedWith: "no-such-writer",
				access: "read",
			}),
		).rejects.toThrow();
		expect(host.teamLeads()).toEqual([]);
		expect(opened.calls).toHaveLength(0);

		await admitHostInput(host.harness, host.orchestratorId, `${GOAL_INTRO}Review ${REPO_REF}`, "g-unknown-shared");
		await waitUntil(() => isIdle(host.harness, host.orchestratorId), (idle) => idle, 5_000);
		expect(host.teamLeads()).toEqual([]);
		expect(opened.calls).toHaveLength(0);
	});

	it("refuses sharedWith target that exists without a workFolder and starts zero leads", async () => {
		const { remoteDir } = createBareRemoteHistory("no-workfolder-target");
		const storeFile = join(dir, "store-nowork.sqlite");
		const notifs = await fakeNotifier(storeFile);
		const stubRoute: TeamLeadRoute = {
			async start() {
				return { childId: "team-lead-nowork", sessionFile: join(dir, "nowork.jsonl") };
			},
			onStop() {},
			async steer() {
				return "queued";
			},
			async restart() {},
			// Target exists as a lead, but route reports no workFolder for it.
			workFolder: () => undefined,
		};
		const host = await startOversightHost({
			storeFile,
			model: SCRIPTED_MODEL,
			models: scriptedModel().models,
			route: stubRoute,
			ports: makeHostPorts(new Map(), new Map()),
			notifier: notifs.notifier,
			now: () => NOW,
		} as OversightHostOptions);
		openHarnesses.push(host.harness);

		await host.startAllowed("Target without workFolder", [], { name: "no-folder-lead" });
		expect(host.teamLeads()).toHaveLength(1);

		await expect(
			host.startAllowed("Shared reader", [], {
				name: "reader",
				workspace: "shared-one-writer",
				sharedWith: "no-folder-lead",
				access: "read",
			}),
		).rejects.toThrow();
		expect(host.teamLeads()).toHaveLength(1);
	});
});

describe("team_lead.md shared-folder writer rules", () => {
	it("documents that only the designated writer commits in a shared folder", () => {
		const teamLeadPrompt = readFileSync(new URL("../../../agents/team_lead.md", import.meta.url), "utf8");
		expect(teamLeadPrompt).toMatch(/shared/i);
		expect(teamLeadPrompt).toMatch(/designated writer|only the .*writer.*commits|non-writer/i);
	});
});
