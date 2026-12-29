import type { LaunchOptions } from "../secret_sharing/team_lead_launch.ts";
import { exportOf } from "./host_modules.ts";

/**
 * The pinned contract of repo_workspace/ (slice 27, A job starts from a repo, epic E12).
 *
 * repo_workspace/repo_goal.ts: `repoOf(text)` is the first `repo:owner/name` token of a goal or a task, or undefined.
 *   owner and name match `^[A-Za-z0-9][A-Za-z0-9_.-]*$`, and a name that ends in `.git` drops that suffix.
 *   `repoFromLink(text)` (slice 34, ADR-0066) reads `owner/name`, or an https or ssh GitHub link, with or without `.git` or `/tree/...`. Else undefined.
 *
 * repo_workspace/repo_mirror.ts: a GitRun runs ONE git command, given the arguments after `git`, and resolves with its code and output.
 *   - `mirrorPath(reposRoot, repo)` is `reposRoot/owner/name.git`.
 *   - `ensureMirror(git, o)` clones the plain https URL as a bare mirror when the mirror is missing, then always sets the remote-tracking
 *     fetch refspec, fetches with prune, and reads the default branch from the bare HEAD. A failing command throws, and the error names the command and its stderr.
 *   - `addWorktree(git, o)` adds a worktree on `branch`, created from `origin/<defaultBranch>`, in `workDir`.
 *
 * repo_workspace/repo_git.ts: `repoGitArgv(o)` is the argv of one git command inside a bwrap sandbox. The token is the only secret that it names.
 *   The mirror's owner folder and the job's work folder (`<jobDir>/work`, where `<jobDir>` holds the session file) are read-write.
 *
 * stop_delivery/rpc_team_lead_route.ts takes `repos?: { reposRoot, ports, exists }`. A goal that names a repo gets the mirror and the worktree
 * before its pi starts. The route builds each job's GitRun from `repoGitArgv` and runs it through `ports.run`.
 */
export type RepoRef = { owner: string; name: string };
export type GitResult = { code: number; stdout: string; stderr: string };
export type GitRun = (args: string[], o?: { cwd?: string }) => Promise<GitResult>;
export type RepoOf = (text: string) => RepoRef | undefined;
export type MirrorPath = (reposRoot: string, repo: RepoRef) => string;
export type EnsureMirror = (git: GitRun, o: { reposRoot: string; repo: RepoRef; exists(path: string): Promise<boolean> }) => Promise<{ mirror: string; defaultBranch: string }>;
export type AddWorktree = (git: GitRun, o: { mirror: string; workDir: string; branch: string; defaultBranch: string }) => Promise<void>;
export type RepoGitArgv = (o: { launch: LaunchOptions; sessionFile: string; reposRoot: string; mirror: string; args: string[] }) => string[];

export const loadRepoOf = () => exportOf<RepoOf>("../repo_workspace/repo_goal.ts", "repoOf");
export const loadRepoFromLink = () => exportOf<RepoOf>("../repo_workspace/repo_goal.ts", "repoFromLink");
export const loadMirrorPath = () => exportOf<MirrorPath>("../repo_workspace/repo_mirror.ts", "mirrorPath");
export const loadEnsureMirror = () => exportOf<EnsureMirror>("../repo_workspace/repo_mirror.ts", "ensureMirror");
export const loadAddWorktree = () => exportOf<AddWorktree>("../repo_workspace/repo_mirror.ts", "addWorktree");
export const loadRepoGitArgv = () => exportOf<RepoGitArgv>("../repo_workspace/repo_git.ts", "repoGitArgv");
