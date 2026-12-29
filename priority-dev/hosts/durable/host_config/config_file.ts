import { readFileSync } from "node:fs";
import { isMap, isScalar, parseDocument } from "yaml";
import { repoFromLink, repoKey } from "../repo_workspace/repo_goal.ts";
import { SECRET_NAME } from "../secret_sharing/secret_vault.ts";

/** The config file of the host (ADR-0060, ADR-0066). `repoAccess` maps `owner/name` in lower case to the vault names of its team leads. */
export type HostConfig = { version: 1; repoAccess: ReadonlyMap<string, string[]> };

const FIELDS = new Set(["version", "repo_access"]);
const empty = (): HostConfig => ({ version: 1, repoAccess: new Map() });

/** The plain value of the YAML text. An error names the line only: the message of the parser quotes the file. */
function yamlValue(text: string): unknown {
	const document = parseDocument(text);
	const [problem] = document.errors;
	if (problem !== undefined) throw new Error(`The file is no YAML: ${problem.code} at line ${problem.linePos?.[0].line ?? "?"}`);
	const { contents } = document;
	if (!isMap(contents)) throw new Error("The file must be a map with `version` and `repo_access`");
	const unknown = contents.items.map((pair) => String(isScalar(pair.key) ? pair.key.value : pair.key)).find((key) => !FIELDS.has(key));
	if (unknown !== undefined) throw new Error(`Unknown field ${unknown}`);
	return document.toJS();
}

/** A bad value can be a pasted secret, so an error names the key and the place, and never the value. */
function secretList(key: string, value: unknown): string[] {
	if (!Array.isArray(value)) throw new Error(`repo_access ${key} must be a list of vault names`);
	const bad = value.findIndex((name) => typeof name !== "string" || !SECRET_NAME.test(name));
	if (bad === -1) return [...new Set(value as string[])];
	throw new Error(`repo_access ${key}: entry ${bad + 1} is no vault name`);
}

function accessMap(value: unknown): Map<string, string[]> {
	const access = new Map<string, string[]>();
	if (value === undefined || value === null) return access;
	if (typeof value !== "object" || Array.isArray(value)) throw new Error("repo_access must be a map of owner/name to a list of vault names");
	for (const [key, names] of Object.entries(value)) {
		const repo = repoFromLink(key);
		// A link or a `.git` name reads as a repo too, and only the plain `owner/name` is a key.
		if (repo === undefined || `${repo.owner}/${repo.name}` !== key) throw new Error(`repo_access ${key} is no owner/name`);
		if (access.has(repoKey(repo))) throw new Error(`repo_access ${key} is there twice: letter case does not count`);
		access.set(repoKey(repo), secretList(key, names));
	}
	return access;
}

/** The config of the text of the file. The schema is closed: it throws, and the error names the field or the key that is bad. */
export function parseConfig(text: string): HostConfig {
	const { version, repo_access } = yamlValue(text) as { version?: unknown; repo_access?: unknown };
	if (version !== 1) throw new Error("The field version must be 1");
	return { version, repoAccess: accessMap(repo_access) };
}

/** The config of `file`. No file gives no entry. A bad file gives no entry, also not its good ones, and `error` says the cause. */
export function readConfig(file: string): { config: HostConfig; error?: string } {
	try {
		return { config: parseConfig(readFileSync(file, "utf8")) };
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return { config: empty() };
		return { config: empty(), error: `${file}: ${error instanceof Error ? error.message : String(error)}` };
	}
}
