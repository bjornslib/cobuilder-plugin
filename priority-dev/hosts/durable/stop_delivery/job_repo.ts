// The folders of one job on the team lead machine, and its clone of the repo that its goal names.
import { posix } from "node:path";
import type { ProcessPort } from "../../../core/host_ports.ts";
import type { RepoRef } from "../repo_workspace/repo_goal.ts";
import { repoGitArgv } from "../repo_workspace/repo_git.ts";
import { cloneBase, cloneJob, ensureMirror, type GitRun, mirrorPath, repoUrl } from "../repo_workspace/repo_mirror.ts";
import type { LaunchOptions } from "../secret_sharing/team_lead_launch.ts";
import type { TeamLeadMachine } from "../team_lead_machine/team_lead_machine.ts";

/** The mirrors of the repos that goals name: the folder that holds them on the team lead machine, its port, and a check for a path there. */
export type ReposSetting = { reposRoot: string; ports: ProcessPort; exists(path: string): Promise<boolean> };

const GIT_TIMEOUT_MS = 600_000;

/** The job folder of a team lead, when it has one, and the folder that its coding harness runs in. */
export function jobFolders(options: { jobsRoot?: string; machine: { folder: string } }, childId: string): { jobDir: string | undefined; workDir: string } {
	const jobDir = options.jobsRoot === undefined ? undefined : posix.join(options.jobsRoot, childId);
	return { jobDir, workDir: jobDir === undefined ? options.machine.folder : posix.join(jobDir, "work") };
}

/** The repos setting of a route on `machine`: git and the mirror checks run through the port of the machine. */
export function reposOn(reposRoot: string, machine: TeamLeadMachine): ReposSetting {
	return { reposRoot, ports: machine.ports, exists: async (path) => (await machine.ports.run(["test", "-e", path], { cwd: ".", timeoutMs: 60_000 })).exitCode === 0 };
}

/**
 * Make or update the host's mirror of `repo`, then make this job's own clone on `pl/<childId>`. Each git command runs in a sandbox.
 * With `check`, it also makes the base clone of the done check at `<jobDir>/check/base`, with no token, and gives the commit that it holds.
 */
export async function prepareRepo(setting: { repos: ReposSetting; launch: LaunchOptions }, o: { repo: RepoRef; childId: string; sessionFile: string; workDir: string; check: boolean; readOnly?: boolean; baseCommit?: string }): Promise<string | undefined> {
	const { repos, launch: sandboxed } = setting;
	const mirror = mirrorPath(repos.reposRoot, o.repo);
	const gitAs = (use: "mirror" | "job", workDir?: string): GitRun => async (args) => {
		const argv = repoGitArgv({ launch: sandboxed, sessionFile: o.sessionFile, reposRoot: repos.reposRoot, mirror, args, use, workDir });
		const run = await repos.ports.run(argv, { cwd: ".", timeoutMs: GIT_TIMEOUT_MS });
		return { code: run.exitCode, stdout: run.stdout, stderr: run.stderr };
	};
	const { defaultBranch } = await ensureMirror(gitAs("mirror"), { reposRoot: repos.reposRoot, repo: o.repo, exists: (path) => repos.exists(path) });
	await cloneJob(gitAs("job"), { mirror, workDir: o.workDir, branch: `pl/${o.childId}`, defaultBranch, url: repoUrl(o.repo), readOnly: o.readOnly, baseCommit: o.baseCommit });
	if (!o.check) return undefined;
	const checkDir = posix.join(posix.dirname(o.workDir), "check");
	await repos.ports.run(["mkdir", "-p", checkDir], { cwd: ".", timeoutMs: 60_000 });
	return cloneBase(gitAs("job", checkDir), { mirror, dir: posix.join(checkDir, "base"), defaultBranch });
}
