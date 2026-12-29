import { TOKEN_NAME } from "../repo_workspace/repo_git.ts";
import { type RepoRef, repoFromLink, repoKey, repoOf } from "../repo_workspace/repo_goal.ts";
import { type EngineerGrant, missingGrant, refusalOf } from "../secret_sharing/engineer_grant.ts";

/** How one start of the orchestrator goes: the task of the team lead, the secret names that the message gives, and what to say about its repo. */
export type RepoStart = { task: string; secrets: string[]; note?: string; access?: string };

export type RepoStartInput = {
	task: string;
	/** The `repo` of the call: a GitHub link or `owner/name`. */
	repo: string | undefined;
	grant: EngineerGrant;
	/** `repo_access` of the config file, and why it gives no entry. */
	repoAccess: ReadonlyMap<string, string[]>;
	configError: string | undefined;
	/** True when the host has a vault, so a team lead can get secrets. */
	vault: boolean;
};

/** The task with the word `repo:owner/name` of `repo`, so `repo` and the word take one path. */
function withRepo(task: string, repo: string | undefined): string {
	if (repo === undefined) return task;
	const given = repoFromLink(repo);
	if (given === undefined) throw new Error("`repo` is no GitHub repository. Give a GitHub link or owner/name.");
	const asked = repoOf(task);
	if (asked === undefined) return `repo:${given.owner}/${given.name}\n\n${task}`;
	if (repoKey(asked) !== repoKey(given)) throw new Error(`The task names repo:${asked.owner}/${asked.name}, and \`repo\` names another repository. Name one repository.`);
	return task;
}

/** The line to the team lead and the line of the result for a repo of the map. */
function accessOf(repo: RepoRef, secrets: string[]): Pick<RepoStart, "note" | "access"> {
	const full = `${repo.owner}/${repo.name}`;
	const names = [...new Set([...secrets, TOKEN_NAME])].join(", ");
	return {
		note: `The host gives you the repository ${full}. These environment variables hold its token and secrets: ${names}.`,
		access: `access: ${full} ${names}`,
	};
}

/**
 * Check one start against what the engineer gave. A repo of the map that the message names also gives its secrets to its team lead.
 * It throws for a repo that is no GitHub repo or that conflicts with the task, and for a secret or a repo that is not given.
 */
export function repoStart({ repo, grant, repoAccess, configError, vault, ...input }: RepoStartInput): RepoStart {
	const task = withRepo(input.task, repo);
	const asked = repoOf(task);
	const listed = asked !== undefined && grant.repos.has(repoKey(asked)) ? repoAccess.get(repoKey(asked)) : undefined;
	const secrets = [...new Set([...grant.secrets, ...(listed ?? [])])];
	const cause = configError === undefined ? "" : `The config file gives no entry: ${configError}`;
	const missing = missingGrant(task, { ...grant, secrets });
	if (missing !== null) throw new Error([refusalOf(missing, grant), cause].join(" ").trim());
	const start = { task, secrets: vault ? secrets : [] };
	if (asked !== undefined && listed !== undefined && vault) return { ...start, ...accessOf(asked, listed) };
	return asked !== undefined && cause !== "" ? { ...start, access: `access: ${cause}` } : start;
}
