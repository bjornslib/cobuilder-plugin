import { TOKEN_NAME } from "../repo_workspace/repo_git.ts";
import { type RepoRef, repoFromLink, repoKey, repoOf } from "../repo_workspace/repo_goal.ts";
import { type EngineerGrant, missingGrant, refusalOf } from "../secret_sharing/engineer_grant.ts";
import { secretNames } from "../secret_sharing/secret_vault.ts";
import type { AccessMode } from "./launch_spec.ts";

/**
 * How one start of the orchestrator goes: the task of the team lead, the secret names that it gets, and what to say about its repo. With `lacks`, the
 * message does not give it all: the start waits for a press, `secrets` are all the names that Allow gives, and `repo` is the repo of the task.
 */
export type RepoStart = { task: string; secrets: string[]; note?: string; access?: string; lacks?: { why: string; repo: RepoRef | null } };

export type RepoStartInput = {
	task: string;
	/** The `repo` of the call: a GitHub link or `owner/name`. */
	repo: string | undefined;
	grant: EngineerGrant;
	/** Normalized `owner/name` keys of repos already approved for the active goal. */
	goalRepos?: ReadonlySet<string>;
	/** `repo_access` of the config file. */
	repoAccess: ReadonlyMap<string, string[]>;
	/** True when the host has a vault, so a team lead can get secrets. */
	vault: boolean;
	/** Launch access mode; `"read"` omits mapped `repo_access` secrets and `TOKEN_NAME`. */
	access?: AccessMode;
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

type Held = { asked: RepoRef | undefined; mapped: string[] | undefined; given: string[]; vault: boolean; why: string };

/** A start that waits for a press. Allow gives the names of the task, of the message, and of the mapped repo of the task. */
function heldStart(task: string, { asked, mapped, given, vault, why }: Held): RepoStart {
	const secrets = vault ? [...new Set([...secretNames(task), ...given, ...(mapped ?? [])])] : [];
	const note = asked !== undefined && mapped !== undefined && vault ? accessOf(asked, mapped).note : undefined;
	return { task, secrets, note, lacks: { why, repo: asked ?? null } };
}

/**
 * Check one start against what the engineer gave. A repo of the map that the message names also gives its secrets to its team lead.
 * It throws for a repo that is no GitHub repo or that conflicts with the task, and for a secret that is not given on a host with no vault.
 */
export function repoStart({ repo, grant, goalRepos, repoAccess, vault, access, ...input }: RepoStartInput): RepoStart {
	const task = withRepo(input.task, repo);
	const asked = repoOf(task);
	const repos = goalRepos === undefined || goalRepos.size === 0 ? grant.repos : new Set([...grant.repos, ...goalRepos]);
	const readOnly = access === "read";
	const listed = !readOnly && asked !== undefined && repos.has(repoKey(asked)) ? repoAccess.get(repoKey(asked)) : undefined;
	const secrets = [...new Set([...grant.secrets, ...(listed ?? [])])];
	const missing = missingGrant(task, { ...grant, repos, secrets });
	if (missing !== null) {
		const why = refusalOf(missing, grant);
		if (!vault && missing.secrets.length > 0) throw new Error(why);
		const mapped = readOnly || asked === undefined ? undefined : repoAccess.get(repoKey(asked));
		return heldStart(task, { asked, mapped, given: secrets, vault, why });
	}
	const start = { task, secrets: vault ? secrets : [] };
	if (asked !== undefined && listed !== undefined && vault) return { ...start, ...accessOf(asked, listed) };
	return start;
}
