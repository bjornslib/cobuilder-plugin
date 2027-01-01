import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { startOversightHost } from "../team_lead_oversight/oversight_host.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeRoute, type OversightHostOptions, STEERABLE_READ_OUTPUT, toolResultTexts } from "../test_support/oversight_modules.ts";
import { READ_OUTPUT } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { sessionReadOf } from "../test_support/session_read_argv.ts";
import { CHILD_ID, CONTINUE_TEXT, STOP_LEAF, TEAM_LEAD_FILE, sessionTextAt } from "../test_support/steer_gate_modules.ts";
import { steeringModel } from "../test_support/steering_model.ts";
import { context, isIdle, textsOf, waitUntil } from "../test_support/transcript_reader.ts";
import type { GitResult } from "./repo_mirror.ts";

// Slice 13, "A team lead knows when it is behind" (epic ensemble-shapes/S4).
// Tests `behindNotice`, behind-branch detection (`commitsBehind` / `behindNoticesForLead`) against
// real local bare git remotes + two sibling clones, host delivery on stop/steer without ever
// running `git merge` or `git rebase`, and the self-merge instruction in `agents/team_lead.md`.

const execFileAsync = promisify(execFile);
const TIMEOUT = 30_000;
const NOW = 1_700_000_000_000;
const IDENTITY = {
	GIT_AUTHOR_NAME: "Test",
	GIT_AUTHOR_EMAIL: "test@example.test",
	GIT_COMMITTER_NAME: "Test",
	GIT_COMMITTER_EMAIL: "test@example.test",
};

const TEAM_LEAD_PROMPT_FILE = join(import.meta.dirname, "../../..", "agents", "team_lead.md");
const GIT_SYNC_SPECIFIER = "./git_sync.ts";

type GitRunWithEnv = (args: string[], o?: { cwd?: string; env?: Record<string, string> }) => Promise<GitResult>;
type BehindNotice = (o: { branch: string; behindBy: number }) => string | null;
type BehindCheck = { branch: string; behindBy: number; notice?: string };
type CommitsBehind = (o: { git: GitRunWithEnv; targetRef: string; branch?: string; fetch?: boolean; workDir?: string }) => Promise<BehindCheck | null>;
type BehindNoticesForLead = (workFolder: string | undefined, childId?: string) => Promise<string[]>;
type GitSyncBehindModule = {
	behindNotice: BehindNotice;
	commitsBehind: CommitsBehind;
	behindNoticesForLead: BehindNoticesForLead;
};

async function loadBehindSync(): Promise<GitSyncBehindModule> {
	// Dynamic variable specifier keeps vitest collection clean and fails strictly on assertions before Slice 13 exists.
	const mod = (await import(/* @vite-ignore */ GIT_SYNC_SPECIFIER).catch(() => null)) as Partial<GitSyncBehindModule> | null;
	expect(mod, "repo_workspace/git_sync.ts must exist").not.toBeNull();
	expect(typeof mod!.behindNotice, "git_sync.ts must export behindNotice").toBe("function");
	expect(typeof mod!.commitsBehind, "git_sync.ts must export commitsBehind").toBe("function");
	expect(typeof mod!.behindNoticesForLead, "git_sync.ts must export behindNoticesForLead").toBe("function");
	return mod as GitSyncBehindModule;
}

async function loadBehindNoticeOnly(): Promise<BehindNotice> {
	const mod = (await import(/* @vite-ignore */ GIT_SYNC_SPECIFIER).catch(() => null)) as Partial<GitSyncBehindModule> | null;
	expect(mod, "repo_workspace/git_sync.ts must exist").not.toBeNull();
	expect(typeof mod!.behindNotice, "git_sync.ts must export behindNotice").toBe("function");
	return mod!.behindNotice!;
}

let dir: string;
const openHarnesses: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "git-sync-behind-"));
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

function createRemoteWithTwoClones(name: string, opts: { cloneABranch?: string; cloneBBranch?: string } = {}) {
	const cloneABranch = opts.cloneABranch ?? "pl/lead-1";
	const cloneBBranch = opts.cloneBBranch ?? "main";
	const base = join(dir, name);
	const seedDir = join(base, "seed");
	const remoteDir = join(base, "origin.git");
	const cloneA = join(base, "clone-a");
	const cloneB = join(base, "clone-b");

	mkdirSync(base, { recursive: true });
	execFileSync("git", ["init", "-q", "-b", "main", seedDir], { env: { ...process.env, ...IDENTITY } });
	writeFileSync(join(seedDir, "README.md"), "base repo\n", "utf8");
	gitSync(seedDir, ["add", "README.md"]);
	gitSync(seedDir, ["commit", "-q", "-m", "initial commit"]);

	execFileSync("git", ["clone", "-q", "--bare", seedDir, remoteDir], { env: { ...process.env, ...IDENTITY } });
	gitSync(remoteDir, ["symbolic-ref", "HEAD", "refs/heads/main"]);

	execFileSync("git", ["clone", "-q", remoteDir, cloneA], { env: { ...process.env, ...IDENTITY } });
	gitSync(cloneA, ["checkout", "-q", "-b", cloneABranch]);

	execFileSync("git", ["clone", "-q", remoteDir, cloneB], { env: { ...process.env, ...IDENTITY } });
	if (cloneBBranch !== "main") gitSync(cloneB, ["checkout", "-q", "-b", cloneBBranch]);

	const initialHead = gitSync(cloneA, ["rev-parse", "HEAD"]).trim();
	return { remoteDir, cloneA, cloneB, cloneABranch, cloneBBranch, initialHead };
}

function makeHostPort(sessionText: string, fallbackCwd: string): ProcessPort {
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
					stdout: JSON.stringify({ ...READ_OUTPUT, ...STEERABLE_READ_OUTPUT, leaf_id: STOP_LEAF }, null, 2),
					stderr: "",
				};
			}
			const file = sessionReadOf(argv);
			if (file !== undefined) {
				if (file === TEAM_LEAD_FILE) return { exitCode: 0, stdout: sessionText, stderr: "" };
				return { exitCode: 1, stdout: "", stderr: `${argv[0]}: ${file}: No such file or directory` };
			}
			return { exitCode: 127, stdout: "", stderr: `unsupported command: ${argv.join(" ")}` };
		},
	};
}

describe("behindNotice unit contract", () => {
	it("formats Behind <branch> by <N> commits. as a single line with zero newlines", async () => {
		const behindNotice = await loadBehindNoticeOnly();
		const line = behindNotice({ branch: "main", behindBy: 3 });

		expect(line).toBe("Behind main by 3 commits.");
		expect(line).not.toContain("\n");
		expect(line).not.toContain("\r");
	});

	it("formats single-commit behind notices for sibling branches as one single line naming branch and 1", async () => {
		const behindNotice = await loadBehindNoticeOnly();
		const line = behindNotice({ branch: "pl/lead-2", behindBy: 1 });

		expect(typeof line).toBe("string");
		expect(line).toContain("pl/lead-2");
		expect(line).toContain("1");
		expect(line).toMatch(/^Behind pl\/lead-2 by 1 commits?\.$/);
		expect(line).not.toContain("\n");
		expect(line).not.toContain("\r");
	});

	it("returns empty string (or null) when behindBy is 0 or negative", async () => {
		const behindNotice = await loadBehindNoticeOnly();
		const zero = behindNotice({ branch: "main", behindBy: 0 });
		const negative = behindNotice({ branch: "main", behindBy: -2 });

		expect(zero === "" || zero === null).toBe(true);
		expect(negative === "" || negative === null).toBe(true);
	});
});

describe("real git behind-branch detection (commitsBehind / behindNoticesForLead)", () => {
	it("detects when Clone B pushes 2 commits to origin/main without merging or altering Clone A's HEAD or worktree", { timeout: TIMEOUT }, async () => {
		const { behindNotice, commitsBehind, behindNoticesForLead } = await loadBehindSync();
		const { cloneA, cloneB, initialHead } = createRemoteWithTwoClones("two-behind-main", {
			cloneABranch: "pl/lead-1",
			cloneBBranch: "main",
		});

		const indexBefore = await readFile(join(cloneA, ".git", "index"));

		// Sibling Clone B advances origin/main by 2 commits.
		commitFiles(cloneB, "sibling commit 1", { "sibling/one.txt": "from clone B 1\n" });
		commitFiles(cloneB, "sibling commit 2", { "sibling/two.txt": "from clone B 2\n" });
		gitSync(cloneB, ["push", "-q", "origin", "main"]);

		const result = await commitsBehind({
			git: repoGit(cloneA),
			targetRef: "origin/main",
			branch: "main",
			fetch: true,
		});

		expect(result).not.toBeNull();
		expect(result!.branch).toBe("main");
		expect(result!.behindBy).toBe(2);
		expect(behindNotice(result!)).toBe("Behind main by 2 commits.");

		const leadNotices = await behindNoticesForLead(cloneA, "lead-1");
		expect(leadNotices).toContain("Behind main by 2 commits.");

		// Host detection must NEVER execute git merge or git rebase on Clone A.
		expect(gitSync(cloneA, ["rev-parse", "HEAD"]).trim()).toBe(initialHead);
		expect(gitSync(cloneA, ["branch", "--show-current"]).trim()).toBe("pl/lead-1");
		expect(existsSync(join(cloneA, "sibling/one.txt"))).toBe(false);
		expect(existsSync(join(cloneA, "sibling/two.txt"))).toBe(false);
		expect(await readFile(join(cloneA, "README.md"), "utf8")).toBe("base repo\n");
		expect(Buffer.compare(await readFile(join(cloneA, ".git", "index")), indexBefore)).toBe(0);
	});

	it("detects behind commits on a sibling branch (origin/pl/lead-2)", { timeout: TIMEOUT }, async () => {
		const { behindNotice, commitsBehind } = await loadBehindSync();
		const { cloneA, cloneB, initialHead } = createRemoteWithTwoClones("sibling-branch-behind", {
			cloneABranch: "pl/lead-1",
			cloneBBranch: "pl/lead-2",
		});

		commitFiles(cloneB, "sibling lead-2 work", { "src/sibling.ts": "export const s = 2;\n" });
		gitSync(cloneB, ["push", "-q", "origin", "pl/lead-2"]);

		const result = await commitsBehind({
			git: repoGit(cloneA),
			targetRef: "origin/pl/lead-2",
			branch: "pl/lead-2",
			fetch: true,
		});

		expect(result).not.toBeNull();
		expect(result!.branch).toBe("pl/lead-2");
		expect(result!.behindBy).toBe(1);
		const formatted = behindNotice(result!);
		expect(formatted).toContain("pl/lead-2");
		expect(formatted).toContain("1");
		expect(formatted).not.toContain("\n");
		expect(gitSync(cloneA, ["rev-parse", "HEAD"]).trim()).toBe(initialHead);
	});

	it("returns null once Clone A itself runs git merge origin/main", { timeout: TIMEOUT }, async () => {
		const { commitsBehind, behindNoticesForLead } = await loadBehindSync();
		const { cloneA, cloneB } = createRemoteWithTwoClones("after-self-merge", {
			cloneABranch: "pl/lead-1",
			cloneBBranch: "main",
		});

		commitFiles(cloneB, "main advance 1", { "m1.txt": "one\n" });
		commitFiles(cloneB, "main advance 2", { "m2.txt": "two\n" });
		gitSync(cloneB, ["push", "-q", "origin", "main"]);

		const beforeMerge = await commitsBehind({
			git: repoGit(cloneA),
			targetRef: "origin/main",
			branch: "main",
			fetch: true,
		});
		expect(beforeMerge?.behindBy).toBe(2);

		// Team lead merges origin/main itself.
		gitSync(cloneA, ["merge", "-q", "--no-edit", "origin/main"]);

		const afterMerge = await commitsBehind({
			git: repoGit(cloneA),
			targetRef: "origin/main",
			branch: "main",
			fetch: true,
		});
		expect(afterMerge).toBeNull();
		expect(await behindNoticesForLead(cloneA, "lead-1")).toEqual([]);
	});

	it("returns null when Clone A has commits ahead on its own branch and origin/main has 0 new commits", { timeout: TIMEOUT }, async () => {
		const { commitsBehind, behindNoticesForLead } = await loadBehindSync();
		const { cloneA } = createRemoteWithTwoClones("ahead-not-behind", {
			cloneABranch: "pl/lead-1",
			cloneBBranch: "main",
		});

		commitFiles(cloneA, "lead 1 local work 1", { "a1.txt": "a1\n" });
		commitFiles(cloneA, "lead 1 local work 2", { "a2.txt": "a2\n" });

		const result = await commitsBehind({
			git: repoGit(cloneA),
			targetRef: "origin/main",
			branch: "main",
			fetch: true,
		});
		expect(result).toBeNull();
		expect(await behindNoticesForLead(cloneA, "lead-1")).toEqual([]);
	});
});

describe("host delivery & team_lead.md prompt wiring", () => {
	async function openHostWithClone(cloneA: string) {
		const storeFile = join(dir, `store-${Math.random().toString(36).slice(2)}.sqlite`);
		const fake = fakeRoute();
		const workFolders = new Map<string, string>();
		const model = steeringModel((stop) => ({
			name: "steer_team_lead",
			args: { childId: stop.childId, text: CONTINUE_TEXT },
		}));

		fake.route.workFolder = (childId) => workFolders.get(childId);

		const host = await startOversightHost({
			storeFile,
			model: SCRIPTED_MODEL,
			models: model.models,
			route: fake.route,
			ports: makeHostPort(sessionTextAt(), cloneA),
			notifier: (await fakeNotifier(storeFile)).notifier,
			now: () => NOW,
		} as OversightHostOptions);
		openHarnesses.push(host.harness);

		const { childId } = await host.startTeamLead("Work on repository task");
		workFolders.set(childId, cloneA);

		return { host, fake, childId };
	}

	it("surfaces the one-line behind notice when a team lead stops/steers behind origin/main by 2 commits without merging Clone A", { timeout: TIMEOUT }, async () => {
		const { cloneA, cloneB, initialHead } = createRemoteWithTwoClones("host-behind-2", {
			cloneABranch: `pl/${CHILD_ID}`,
			cloneBBranch: "main",
		});

		// Sibling Clone B pushes 2 new commits to origin/main while Clone A stays at initialHead.
		commitFiles(cloneB, "sibling 1", { "from_b_1.txt": "one\n" });
		commitFiles(cloneB, "sibling 2", { "from_b_2.txt": "two\n" });
		gitSync(cloneB, ["push", "-q", "origin", "main"]);

		const { host, fake, childId } = await openHostWithClone(cloneA);
		await fake.stop(STOP_LEAF, childId);

		await waitUntil(
			async () => (await toolResultTexts(host.harness, host.orchestratorId)).length >= 1 && (await isIdle(host.harness, host.orchestratorId)),
			(ready) => ready,
			10_000,
		);

		const userMessages = await textsOf(host.harness, host.orchestratorId, "user");
		const deliveredToLead = fake.steered.some((s) => s.childId === childId && s.text.includes("Behind main by 2 commits."));
		const deliveredInStop = userMessages.some((m) => m.includes("Behind main by 2 commits."));

		expect(
			deliveredToLead || deliveredInStop,
			`host must surface one-line notice "Behind main by 2 commits." to team lead or stop delivery; steered=${JSON.stringify(fake.steered)}`,
		).toBe(true);

		// Host must NEVER merge or rebase Clone A on behalf of the lead.
		expect(gitSync(cloneA, ["rev-parse", "HEAD"]).trim()).toBe(initialHead);
		expect(gitSync(cloneA, ["branch", "--show-current"]).trim()).toBe(`pl/${childId}`);
		expect(existsSync(join(cloneA, "from_b_1.txt"))).toBe(false);
		expect(existsSync(join(cloneA, "from_b_2.txt"))).toBe(false);
	});

	it("emits no behind notice when the lead repo is up to date (0 commits behind)", { timeout: TIMEOUT }, async () => {
		await loadBehindNoticeOnly();
		const { cloneA } = createRemoteWithTwoClones("host-up-to-date", {
			cloneABranch: `pl/${CHILD_ID}`,
			cloneBBranch: "main",
		});

		const { host, fake, childId } = await openHostWithClone(cloneA);
		await fake.stop(STOP_LEAF, childId);

		await waitUntil(
			async () => (await toolResultTexts(host.harness, host.orchestratorId)).length >= 1 && (await isIdle(host.harness, host.orchestratorId)),
			(ready) => ready,
			10_000,
		);

		const userMessages = await textsOf(host.harness, host.orchestratorId, "user");
		expect(fake.steered.some((s) => /\bBehind\b/.test(s.text))).toBe(false);
		expect(userMessages.some((m) => /\bBehind\s+\S+\s+by\s+\d+\s+commit/.test(m))).toBe(false);
	});

	it("priority-dev/agents/team_lead.md instructs the team lead to merge when it receives a behind notice", () => {
		expect(existsSync(TEAM_LEAD_PROMPT_FILE), "priority-dev/agents/team_lead.md must exist").toBe(true);
		const prompt = readFileSync(TEAM_LEAD_PROMPT_FILE, "utf8");

		expect(
			prompt,
			"team_lead.md must describe behind notices",
		).toMatch(/behind\s+(?:notice|a\s+branch|another\s+branch|by|<branch>|[\w/]+\s+by)|Behind\s+<branch>/i);

		expect(
			prompt,
			"team_lead.md must instruct the team lead to merge itself when behind",
		).toMatch(
			/(?:behind\s+(?:notice|a\s+branch|another\s+branch|by|<branch>)|Behind\s+<branch>)[^\n]{0,200}merge|merge[^\n]{0,200}(?:behind\s+(?:notice|a\s+branch|another\s+branch|by|<branch>)|Behind\s+<branch>)/i,
		);
	});
});
