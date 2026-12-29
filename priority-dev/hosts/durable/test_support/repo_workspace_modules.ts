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
 *   - `mirrorPath(reposRoot, repo)` is `reposRoot/.host/owner/name.git`, a path that no team lead sandbox binds.
 *   - `ensureMirror(git, o)` clones the plain https URL as a bare mirror when the mirror is missing, then always sets the remote-tracking
 *     fetch refspec, fetches with prune, and reads the default branch from the bare HEAD. A failing command throws, and the error names the command and its stderr.
 *   - `cloneJob(git, o)` (slice 8, openrig-borrowings) clones the mirror into `workDir` with no hard link, fetches the remote heads of the mirror,
 *     sets origin to `url`, and checks out `branch` at `origin/<defaultBranch>`.
 *
 * repo_workspace/repo_git.ts: `repoGitArgv(o)` is the argv of one git command inside a bwrap sandbox. With `use: "mirror"`, the mirror's owner
 *   folder is read-write and the token is the one secret. With `use: "job"`, the mirror is read-only, the job's work folder
 *   (`<jobDir>/work`, where `<jobDir>` holds the session file) is read-write, and no secret is named.
 *
 * stop_delivery/rpc_team_lead_route.ts takes `repos?: { reposRoot, ports, exists }`. A goal that names a repo gets the mirror and its own clone
 * before its pi starts. The route runs the mirror commands with `use: "mirror"` and the clone commands with `use: "job"`, through `ports.run`.
 */
export type RepoRef = { owner: string; name: string };
export type GitResult = { code: number; stdout: string; stderr: string };
export type GitRun = (args: string[], o?: { cwd?: string }) => Promise<GitResult>;
export type RepoOf = (text: string) => RepoRef | undefined;
export type MirrorPath = (reposRoot: string, repo: RepoRef) => string;
export type EnsureMirror = (git: GitRun, o: { reposRoot: string; repo: RepoRef; exists(path: string): Promise<boolean> }) => Promise<{ mirror: string; defaultBranch: string }>;
export type CloneJob = (git: GitRun, o: { mirror: string; workDir: string; branch: string; defaultBranch: string; url: string }) => Promise<void>;
export type RepoGitArgv = (o: { launch: LaunchOptions; sessionFile: string; reposRoot: string; mirror: string; args: string[]; use: "mirror" | "job" }) => string[];

export const loadRepoOf = () => exportOf<RepoOf>("../repo_workspace/repo_goal.ts", "repoOf");
export const loadRepoFromLink = () => exportOf<RepoOf>("../repo_workspace/repo_goal.ts", "repoFromLink");
export const loadMirrorPath = () => exportOf<MirrorPath>("../repo_workspace/repo_mirror.ts", "mirrorPath");
export const loadEnsureMirror = () => exportOf<EnsureMirror>("../repo_workspace/repo_mirror.ts", "ensureMirror");
export const loadCloneJob = () => exportOf<CloneJob>("../repo_workspace/repo_mirror.ts", "cloneJob");
export const loadRepoGitArgv = () => exportOf<RepoGitArgv>("../repo_workspace/repo_git.ts", "repoGitArgv");
