// The repo list of the config file limits which repos a task may name (ADR-0060). It only limits: it grants no repo and no secret.
import { type RepoRef, repoKey } from "../repo_workspace/repo_goal.ts";
import type { ConfigRead } from "./config_source.ts";

/**
 * Throws when a task must not name `repo`: the list has entries and holds it in neither `repos` nor `repo_access` (ADR-0066), or the file is bad, and
 * its list is unknown. An empty list limits nothing.
 */
export function assertRepoListed({ config, error }: Pick<ConfigRead, "config" | "error">, repo: RepoRef): void {
	const refusal = `The repo list refuses ${repo.owner}/${repo.name}.`;
	if (error !== undefined) throw new Error(`${refusal} The config file gives no entry: ${error}`);
	const key = repoKey(repo);
	if (config.repos.length === 0 || config.repoAccess.has(key) || config.repos.some((listed) => listed.toLowerCase() === key)) return;
	throw new Error(`${refusal} The engineer can add it on the Settings tab of the web page.`);
}
