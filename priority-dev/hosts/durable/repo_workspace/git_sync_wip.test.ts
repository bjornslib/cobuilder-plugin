import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { takeDownTeamLead } from "../goal_delivery/take_down_tool.ts";
import { startOversightHost } from "../team_lead_oversight/oversight_host.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeRoute, type OversightHostOptions } from "../test_support/oversight_modules.ts";
import { LEAF_ID, SESSION_LINES, SESSION_TEXT } from "../test_support/pi_session_file.ts";
import { READ_OUTPUT } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL, scriptedModel } from "../test_support/scripted_model.ts";
import { sessionReadOf } from "../test_support/session_read_argv.ts";
import { CHILD_ID, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import { context, isIdle, textsOf, waitUntil } from "../test_support/transcript_reader.ts";
import type { GitResult } from "./repo_mirror.ts";

// Slice 11, "No stop loses work" (epic ensemble-shapes/S4).
// Tests detached WIP snapshotting (`saveWip` in `repo_workspace/git_sync.ts`) into `refs/priority/wip/<childId>/<seq>`
// using a temporary GIT_INDEX_FILE, plus host wiring in `deliver_stop.ts` and `take_down_tool.ts`.

const execFileAsync = promisify(execFile);
const TIMEOUT = 30_000;
const NOW = 1_700_000_000_000;
const IDENTITY = {
	GIT_AUTHOR_NAME: "Test",
	GIT_AUTHOR_EMAIL: "test@example.test",
	GIT_COMMITTER_NAME: "Test",
	GIT_COMMITTER_EMAIL: "test@example.test",
};

type WipSnapshot = { ref: string; treeHash: string; dirtyFiles: number };
type GitRunWithEnv = (args: string[], o?: { cwd?: string; env?: Record<string, string> }) => Promise<GitResult>;
type SaveWip = (o: { git: GitRunWithEnv; childId: string; seq: number }) => Promise<WipSnapshot | null>;
type GitSyncModule = { saveWip: SaveWip };

const GIT_SYNC_SPECIFIER = "./git_sync.ts";

async function loadSaveWip(): Promise<SaveWip> {
	// Dynamic variable specifier keeps vitest collection clean and fails strictly on assertions before Slice 11 exists.
	const mod = (await import(/* @vite-ignore */ GIT_SYNC_SPECIFIER).catch(() => null)) as Partial<GitSyncModule> | null;
	expect(mod, "repo_workspace/git_sync.ts must exist").not.toBeNull();
	expect(typeof mod!.saveWip, "git_sync.ts must export saveWip").toBe("function");
	return mod!.saveWip!;
}

let dir: string;
const openHarnesses: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "git-sync-wip-"));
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

function gitSync(workDir: string, args: string[]): string {
	return execFileSync("git", ["-C", workDir, ...args], {
		env: { ...process.env, ...IDENTITY },
		encoding: "utf8",
	});
}

function listWipRefs(workDir: string, childId: string): string[] {
	const raw = gitSync(workDir, ["for-each-ref", "--format=%(refname)", `refs/priority/wip/${childId}`]).trim();
	return raw === "" ? [] : raw.split("\n");
}

function createRepo(name: string, branch = "pl/team-lead-1", initialFiles: Record<string, string> = {}): string {
	const workDir = join(dir, name);
	execFileSync("git", ["init", "-q", "-b", "main", workDir], { env: { ...process.env, ...IDENTITY } });
	const files: Record<string, string> = {
		"tracked.txt": "base tracked\n",
		"staged.txt": "base staged\n",
		"unchanged.txt": "stays same\n",
		...initialFiles,
	};
	for (const [file, content] of Object.entries(files)) {
		const full = join(workDir, file);
		mkdirSync(dirname(full), { recursive: true });
		writeFileSync(full, content, "utf8");
	}
	gitSync(workDir, ["add", "-A"]);
	gitSync(workDir, ["commit", "-q", "-m", "initial commit"]);
	gitSync(workDir, ["checkout", "-q", "-b", branch]);
	return workDir;
}

async function makeDirtyThreeWays(workDir: string): Promise<void> {
	// 1. Dirty tracked modification (unstaged)
	await writeFile(join(workDir, "tracked.txt"), "modified unstaged content\n", "utf8");
	// 2. Staged change
	await writeFile(join(workDir, "staged.txt"), "staged content\n", "utf8");
	gitSync(workDir, ["add", "staged.txt"]);
	// 3. Untracked non-ignored file
	await writeFile(join(workDir, "untracked.txt"), "brand new untracked\n", "utf8");
}

function makeHostPort(sessionState: { text: string; leafId: string }, fallbackCwd: string): ProcessPort {
	return {
		async run(argv, options) {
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

async function openHostWithWorkFolder(workFolder: string | undefined, sessionState: { text: string; leafId: string }) {
	const storeFile = join(dir, `store-${Math.random().toString(36).slice(2)}.sqlite`);
	const fake = fakeRoute();
	const workFolders = new Map<string, string>();
	const stopHooks: ((childId: string) => void)[] = [];
	const stopped = new Set<string>();

	fake.route.workFolder = (childId) => workFolders.get(childId);
	fake.route.running = (childId) => !stopped.has(childId);
	fake.route.stop = async (childId) => {
		for (const hook of stopHooks) hook(childId);
		stopped.add(childId);
	};

	const host = await startOversightHost({
		storeFile,
		model: SCRIPTED_MODEL,
		models: scriptedModel().models,
		route: fake.route,
		ports: makeHostPort(sessionState, workFolder ?? dir),
		notifier: (await fakeNotifier(storeFile)).notifier,
		now: () => NOW,
	} as OversightHostOptions);
	openHarnesses.push(host.harness);

	const { childId } = await host.startTeamLead("Work on repository task");
	if (workFolder !== undefined) workFolders.set(childId, workFolder);

	return { host, fake, childId, stopHooks };
}

describe("saveWip unit contract on a real local git repository", () => {
	it("captures dirty tracked modifications, staged changes, and untracked non-ignored files into refs/priority/wip/<childId>/<seq>", { timeout: TIMEOUT }, async () => {
		const saveWip = await loadSaveWip();
		const workDir = createRepo("repo-three-ways");
		await makeDirtyThreeWays(workDir);

		const snapshot = await saveWip({ git: repoGit(workDir), childId: "team-lead-1", seq: 1 });

		expect(snapshot).not.toBeNull();
		expect(snapshot!.ref).toBe("refs/priority/wip/team-lead-1/1");
		expect(snapshot!.dirtyFiles).toBe(3);
		expect(snapshot!.treeHash).toBe(gitSync(workDir, ["rev-parse", `${snapshot!.ref}^{tree}`]).trim());

		expect(listWipRefs(workDir, "team-lead-1")).toContain("refs/priority/wip/team-lead-1/1");
		expect(gitSync(workDir, ["show", `${snapshot!.ref}:tracked.txt`])).toBe("modified unstaged content\n");
		expect(gitSync(workDir, ["show", `${snapshot!.ref}:staged.txt`])).toBe("staged content\n");
		expect(gitSync(workDir, ["show", `${snapshot!.ref}:untracked.txt`])).toBe("brand new untracked\n");
		expect(gitSync(workDir, ["show", `${snapshot!.ref}:unchanged.txt`])).toBe("stays same\n");
	});

	it("respects .gitignore so ignored files are not captured and only-ignored changes return null", { timeout: TIMEOUT }, async () => {
		const saveWip = await loadSaveWip();
		const workDir = createRepo("repo-gitignore", "pl/team-lead-1", {
			".gitignore": "ignored.log\n*.tmp\n",
		});

		await writeFile(join(workDir, "ignored.log"), "secret debug log\n", "utf8");
		await writeFile(join(workDir, "scratch.tmp"), "temp data\n", "utf8");

		const onlyIgnored = await saveWip({ git: repoGit(workDir), childId: "team-lead-1", seq: 1 });
		expect(onlyIgnored).toBeNull();
		expect(listWipRefs(workDir, "team-lead-1")).toEqual([]);

		await writeFile(join(workDir, "kept.txt"), "kept change\n", "utf8");
		const withKept = await saveWip({ git: repoGit(workDir), childId: "team-lead-1", seq: 2 });

		expect(withKept).not.toBeNull();
		expect(withKept!.ref).toBe("refs/priority/wip/team-lead-1/2");
		expect(withKept!.dirtyFiles).toBe(1);
		expect(gitSync(workDir, ["show", `${withKept!.ref}:kept.txt`])).toBe("kept change\n");

		const treeFiles = gitSync(workDir, ["ls-tree", "-r", "--name-only", withKept!.ref]).trim().split("\n");
		expect(treeFiles).toContain("kept.txt");
		expect(treeFiles).not.toContain("ignored.log");
		expect(treeFiles).not.toContain("scratch.tmp");
	});

	it("non-destructive invariant: branch, HEAD, staged index, unstaged diff, status, .git/index bytes, working tree, and stash list remain unchanged", { timeout: TIMEOUT }, async () => {
		const saveWip = await loadSaveWip();
		const workDir = createRepo("repo-nondestructive", "pl/lead-preserve");
		await makeDirtyThreeWays(workDir);

		const branchBefore = gitSync(workDir, ["branch", "--show-current"]).trim();
		const headBefore = gitSync(workDir, ["rev-parse", "HEAD"]).trim();
		const diffCachedBefore = gitSync(workDir, ["diff", "--cached"]);
		const diffUnstagedBefore = gitSync(workDir, ["diff"]);
		const statusBefore = gitSync(workDir, ["status", "--porcelain"]);
		const lsFilesBefore = gitSync(workDir, ["ls-files", "--stage"]);
		const indexBytesBefore = await readFile(join(workDir, ".git", "index"));
		const stashBefore = gitSync(workDir, ["stash", "list"]);

		expect(branchBefore).toBe("pl/lead-preserve");
		expect(diffCachedBefore).toContain("staged content");
		expect(diffUnstagedBefore).toContain("modified unstaged content");
		expect(stashBefore).toBe("");

		const snapshot = await saveWip({ git: repoGit(workDir), childId: "lead-preserve", seq: 1 });
		expect(snapshot).not.toBeNull();

		expect(gitSync(workDir, ["branch", "--show-current"]).trim()).toBe(branchBefore);
		expect(gitSync(workDir, ["rev-parse", "HEAD"]).trim()).toBe(headBefore);
		expect(gitSync(workDir, ["diff", "--cached"])).toBe(diffCachedBefore);
		expect(gitSync(workDir, ["diff"])).toBe(diffUnstagedBefore);
		expect(gitSync(workDir, ["status", "--porcelain"])).toBe(statusBefore);
		expect(gitSync(workDir, ["ls-files", "--stage"])).toBe(lsFilesBefore);
		const indexBytesAfter = await readFile(join(workDir, ".git", "index"));
		expect(Buffer.compare(indexBytesAfter, indexBytesBefore)).toBe(0);
		expect(gitSync(workDir, ["stash", "list"])).toBe("");

		expect(await readFile(join(workDir, "tracked.txt"), "utf8")).toBe("modified unstaged content\n");
		expect(await readFile(join(workDir, "staged.txt"), "utf8")).toBe("staged content\n");
		expect(await readFile(join(workDir, "untracked.txt"), "utf8")).toBe("brand new untracked\n");
	});

	it("returns null and creates no WIP ref when the working tree is clean and identical to HEAD", { timeout: TIMEOUT }, async () => {
		const saveWip = await loadSaveWip();
		const workDir = createRepo("repo-clean");

		const snapshot = await saveWip({ git: repoGit(workDir), childId: "team-lead-1", seq: 1 });

		expect(snapshot).toBeNull();
		expect(listWipRefs(workDir, "team-lead-1")).toEqual([]);
	});

	it("increments <seq> across repeated calls without overwriting earlier WIP snapshots", { timeout: TIMEOUT }, async () => {
		const saveWip = await loadSaveWip();
		const workDir = createRepo("repo-repeated");

		await writeFile(join(workDir, "tracked.txt"), "snapshot version 1\n", "utf8");
		const first = await saveWip({ git: repoGit(workDir), childId: "team-lead-1", seq: 1 });

		await writeFile(join(workDir, "tracked.txt"), "snapshot version 2\n", "utf8");
		await writeFile(join(workDir, "extra.txt"), "added in v2\n", "utf8");
		const second = await saveWip({ git: repoGit(workDir), childId: "team-lead-1", seq: 2 });

		expect(first).not.toBeNull();
		expect(second).not.toBeNull();
		expect(first!.ref).toBe("refs/priority/wip/team-lead-1/1");
		expect(second!.ref).toBe("refs/priority/wip/team-lead-1/2");
		expect(listWipRefs(workDir, "team-lead-1")).toEqual([
			"refs/priority/wip/team-lead-1/1",
			"refs/priority/wip/team-lead-1/2",
		]);
		expect(gitSync(workDir, ["show", "refs/priority/wip/team-lead-1/1:tracked.txt"])).toBe("snapshot version 1\n");
		expect(gitSync(workDir, ["show", "refs/priority/wip/team-lead-1/2:tracked.txt"])).toBe("snapshot version 2\n");
		expect(gitSync(workDir, ["show", "refs/priority/wip/team-lead-1/2:extra.txt"])).toBe("added in v2\n");
	});
});

describe("host wiring: saveWip triggered at team-lead stop and before take-down", () => {
	it("creates a WIP snapshot ref on each team-lead stop without altering branch or index, preserving earlier snapshots", { timeout: TIMEOUT }, async () => {
		const workDir = createRepo("host-stop-repo", `pl/${CHILD_ID}`);
		await makeDirtyThreeWays(workDir);

		const branchBefore = gitSync(workDir, ["branch", "--show-current"]).trim();
		const headBefore = gitSync(workDir, ["rev-parse", "HEAD"]).trim();
		const diffCachedBefore = gitSync(workDir, ["diff", "--cached"]);
		const indexBytesBefore = await readFile(join(workDir, ".git", "index"));

		const sessionState = { text: SESSION_TEXT, leafId: LEAF_ID };
		const { host, fake, childId } = await openHostWithWorkFolder(workDir, sessionState);

		await fake.stop(LEAF_ID, childId);
		await waitUntil(() => isIdle(host.harness, host.orchestratorId), (idle) => idle, 5_000);

		const refsAfterStop1 = listWipRefs(workDir, childId);
		expect(refsAfterStop1.length, "stop delivery must create a WIP snapshot ref").toBe(1);
		const firstRef = refsAfterStop1[0]!;
		expect(firstRef).toMatch(new RegExp(`^refs/priority/wip/${childId}/\\d+$`));
		expect(gitSync(workDir, ["show", `${firstRef}:tracked.txt`])).toBe("modified unstaged content\n");
		expect(gitSync(workDir, ["show", `${firstRef}:staged.txt`])).toBe("staged content\n");
		expect(gitSync(workDir, ["show", `${firstRef}:untracked.txt`])).toBe("brand new untracked\n");

		expect(gitSync(workDir, ["branch", "--show-current"]).trim()).toBe(branchBefore);
		expect(gitSync(workDir, ["rev-parse", "HEAD"]).trim()).toBe(headBefore);
		expect(gitSync(workDir, ["diff", "--cached"])).toBe(diffCachedBefore);
		expect(Buffer.compare(await readFile(join(workDir, ".git", "index")), indexBytesBefore)).toBe(0);

		// Second stop with new dirty changes creates a second distinct WIP snapshot without overwriting the first.
		await writeFile(join(workDir, "tracked.txt"), "second stop content\n", "utf8");
		const m5 = JSON.stringify({
			type: "message",
			id: "m5",
			parentId: LEAF_ID,
			timestamp: "2026-12-12T09:00:10.000Z",
			message: { role: "assistant", content: [{ type: "text", text: "Second stop." }] },
		});
		sessionState.text = `${[...SESSION_LINES, m5].join("\n")}\n`;
		sessionState.leafId = "m5";

		await fake.stop("m5", childId);
		await waitUntil(() => isIdle(host.harness, host.orchestratorId), (idle) => idle, 5_000);

		const refsAfterStop2 = listWipRefs(workDir, childId);
		expect(refsAfterStop2.length, "second stop must create a second distinct WIP snapshot ref").toBe(2);
		const secondRef = refsAfterStop2.find((r) => r !== firstRef)!;
		expect(secondRef).toBeDefined();
		expect(gitSync(workDir, ["show", `${firstRef}:tracked.txt`])).toBe("modified unstaged content\n");
		expect(gitSync(workDir, ["show", `${secondRef}:tracked.txt`])).toBe("second stop content\n");
	});

	it("takeDownTeamLead saves a WIP snapshot BEFORE stopping the lead, returns wipSaved: true, and leaves branch and index untouched", { timeout: TIMEOUT }, async () => {
		const workDir = createRepo("host-takedown-repo", `pl/${CHILD_ID}`);
		await makeDirtyThreeWays(workDir);

		const branchBefore = gitSync(workDir, ["branch", "--show-current"]).trim();
		const headBefore = gitSync(workDir, ["rev-parse", "HEAD"]).trim();
		const diffCachedBefore = gitSync(workDir, ["diff", "--cached"]);
		const indexBytesBefore = await readFile(join(workDir, ".git", "index"));

		const sessionState = { text: SESSION_TEXT, leafId: LEAF_ID };
		const { host, childId, stopHooks } = await openHostWithWorkFolder(workDir, sessionState);

		let wipRefsAtStopCall: string[] = [];
		stopHooks.push((id) => {
			wipRefsAtStopCall = listWipRefs(workDir, id);
		});

		const result = await takeDownTeamLead(host, childId);

		expect(result.stopped).toBe(true);
		expect(result.wipSaved).toBe(true);
		expect(wipRefsAtStopCall.length, "WIP snapshot must be saved BEFORE route.stop runs").toBe(1);
		const ref = wipRefsAtStopCall[0]!;
		expect(ref).toMatch(new RegExp(`^refs/priority/wip/${childId}/\\d+$`));
		expect(gitSync(workDir, ["show", `${ref}:tracked.txt`])).toBe("modified unstaged content\n");
		expect(gitSync(workDir, ["show", `${ref}:staged.txt`])).toBe("staged content\n");
		expect(gitSync(workDir, ["show", `${ref}:untracked.txt`])).toBe("brand new untracked\n");

		expect(gitSync(workDir, ["branch", "--show-current"]).trim()).toBe(branchBefore);
		expect(gitSync(workDir, ["rev-parse", "HEAD"]).trim()).toBe(headBefore);
		expect(gitSync(workDir, ["diff", "--cached"])).toBe(diffCachedBefore);
		expect(Buffer.compare(await readFile(join(workDir, ".git", "index")), indexBytesBefore)).toBe(0);
	});

	it("succeeds cleanly without crashing (wipSaved: false) on stop delivery and take-down when workFolder is undefined or non-git", { timeout: TIMEOUT }, async () => {
		// Case A: workFolder is undefined
		const sessionStateA = { text: SESSION_TEXT, leafId: LEAF_ID };
		const sceneA = await openHostWithWorkFolder(undefined, sessionStateA);

		await sceneA.fake.stop(LEAF_ID, sceneA.childId);
		await waitUntil(() => isIdle(sceneA.host.harness, sceneA.host.orchestratorId), (idle) => idle, 5_000);
		const resA = await takeDownTeamLead(sceneA.host, sceneA.childId);
		expect(resA.stopped).toBe(true);
		expect(resA.wipSaved).toBe(false);
		expect(resA.unmerged).toBeNull();

		// Case B: workFolder exists on disk but is NOT a git repository
		const nonGitDir = join(dir, "non-git-work");
		mkdirSync(nonGitDir, { recursive: true });
		await writeFile(join(nonGitDir, "notes.txt"), "not a git repo\n", "utf8");

		const sessionStateB = { text: SESSION_TEXT, leafId: LEAF_ID };
		const sceneB = await openHostWithWorkFolder(nonGitDir, sessionStateB);

		await sceneB.fake.stop(LEAF_ID, sceneB.childId);
		await waitUntil(() => isIdle(sceneB.host.harness, sceneB.host.orchestratorId), (idle) => idle, 5_000);
		const resB = await takeDownTeamLead(sceneB.host, sceneB.childId);
		expect(resB.stopped).toBe(true);
		expect(resB.wipSaved).toBe(false);
		expect(resB.unmerged).toBeNull();
	});

	it("logs the WIP save error and still delivers the stop cleanly to the orchestrator when git fails during WIP save", { timeout: TIMEOUT }, async () => {
		const workDir = createRepo("host-failing-wip-repo", `pl/${CHILD_ID}`);
		await makeDirtyThreeWays(workDir);
		// Corrupt .git/index so `git add -A` fails inside saveWip during stop delivery.
		await writeFile(join(workDir, ".git", "index"), "corrupt-index-bytes", "utf8");

		const sessionState = { text: SESSION_TEXT, leafId: LEAF_ID };
		const { host, fake, childId } = await openHostWithWorkFolder(workDir, sessionState);

		const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		try {
			await fake.stop(LEAF_ID, childId);
			await waitUntil(() => isIdle(host.harness, host.orchestratorId), (idle) => idle, 5_000);

			const userMessages = await textsOf(host.harness, host.orchestratorId, "user");
			expect(
				userMessages.some((m) => m.includes(`<team-lead-data childId="${childId}">`) && m.includes(`leafId: ${LEAF_ID}`)),
				"stop must still be delivered to the orchestrator even when WIP save fails",
			).toBe(true);
			expect(listWipRefs(workDir, childId)).toEqual([]);

			expect(errorSpy, "stop delivery must log the WIP save error").toHaveBeenCalled();
			const logged = errorSpy.mock.calls.map((args) => args.map(String).join(" "));
			expect(
				logged.some((msg) => /wip/i.test(msg) && /fail|error|corrupt|index/i.test(msg)),
				`expected console.error to log the WIP save failure, got: ${JSON.stringify(logged)}`,
			).toBe(true);
		} finally {
			errorSpy.mockRestore();
		}
	});
});
