import { readFileSync } from "node:fs";
import { isMap, isScalar, parseDocument } from "yaml";
import { repoFromLink, repoKey } from "../repo_workspace/repo_goal.ts";
import { modelRef } from "../conversation_host/orchestrator_model.ts";
import { SECRET_NAME } from "../secret_sharing/secret_vault.ts";

/** The YAML name of each model field of the file. */
export const MODEL_KEYS = { orchestrator: "orchestrator", teamLead: "team_lead", subAgent: "sub_agent" } as const;
export type ModelField = keyof typeof MODEL_KEYS;
export const MODEL_FIELDS = Object.keys(MODEL_KEYS) as ModelField[];

/**
 * The config file of the host (ADR-0060, ADR-0066). `repoAccess` maps `owner/name` in lower case to the vault names of its team leads.
 * `models` holds only the fields that the file sets. `teamLeadFallbacks`: the models that a team lead goes to, in order, when the provider of its model keeps failing.
 */
export type HostConfig = { version: 1; repos: string[]; repoAccess: ReadonlyMap<string, string[]>; models: Partial<Record<ModelField, string>>; teamLeadFallbacks?: string[] };

/** The YAML name of `teamLeadFallbacks`, in the map `models`. */
export const FALLBACKS_KEY = "team_lead_fallbacks";

const FIELDS = new Set(["version", "repo_access", "repos", "models"]);
export const emptyConfig = (): HostConfig => ({ version: 1, repos: [], repoAccess: new Map(), models: {} });

/** The plain value of the YAML text. An error names the line only: the message of the parser quotes the file. */
function yamlValue(text: string): unknown {
	const document = parseDocument(text);
	const [problem] = document.errors;
	if (problem !== undefined) throw new Error(`The file is no YAML: ${problem.code} at line ${problem.linePos?.[0].line ?? "?"}`);
	const { contents } = document;
	if (!isMap(contents)) throw new Error("The file must be a map with `version`");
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
		const repo = plainRepo(key);
		if (repo === undefined) throw new Error(`repo_access ${key} is no owner/name`);
		if (access.has(repoKey(repo))) throw new Error(`repo_access ${key} is there twice: letter case does not count`);
		access.set(repoKey(repo), secretList(key, names));
	}
	return access;
}

/** A link or a `.git` name reads as a repo too, and only the plain `owner/name` is one here. */
function plainRepo(text: string) {
	const repo = repoFromLink(text);
	return repo !== undefined && `${repo.owner}/${repo.name}` === text ? repo : undefined;
}

/** True for a plain `owner/name`: an entry of the repo list. */
export const isRepoName = (value: unknown): value is string => typeof value === "string" && plainRepo(value) !== undefined;

function repoList(value: unknown): string[] {
	if (value === undefined || value === null) return [];
	if (!Array.isArray(value)) throw new Error("repos must be a list of owner/name");
	const bad = value.findIndex((repo) => !isRepoName(repo));
	if (bad !== -1) throw new Error(`repos: entry ${bad + 1} is no owner/name`);
	return value as string[];
}

function isModel(value: unknown): value is string {
	if (typeof value !== "string") return false;
	try {
		modelRef(value);
		return true;
	} catch {
		return false;
	}
}

/** An error names the field and never the value, which can be a pasted secret. */
function modelMap(value: unknown): HostConfig["models"] {
	if (value === undefined || value === null) return {};
	if (typeof value !== "object" || Array.isArray(value)) throw new Error("models must be a map of a role to provider/model");
	const models: HostConfig["models"] = {};
	for (const [key, model] of Object.entries(value)) {
		if (key === FALLBACKS_KEY) continue;
		const field = MODEL_FIELDS.find((candidate) => MODEL_KEYS[candidate] === key);
		if (field === undefined) throw new Error(`Unknown field models.${key}`);
		if (!isModel(model)) throw new Error(`models.${key} must be provider/model`);
		models[field] = model;
	}
	return models;
}

/** The fallbacks in the map `models`. Like `modelMap`, an error names no value. */
function fallbackList(models: unknown): Pick<HostConfig, "teamLeadFallbacks"> {
	const value = (models as Record<string, unknown> | null | undefined)?.[FALLBACKS_KEY];
	if (value === undefined || value === null) return {};
	if (!Array.isArray(value)) throw new Error(`models.${FALLBACKS_KEY} must be a list of provider/model`);
	const bad = value.findIndex((model) => !isModel(model));
	if (bad !== -1) throw new Error(`models.${FALLBACKS_KEY}: entry ${bad + 1} must be provider/model`);
	return { teamLeadFallbacks: value as string[] };
}

/** The config of the text of the file. The schema is closed: it throws, and the error names the field or the key that is bad. */
export function parseConfig(text: string): HostConfig {
	const { version, repo_access, repos, models } = yamlValue(text) as Record<string, unknown>;
	if (version !== 1) throw new Error("The field version must be 1");
	return { version, repos: repoList(repos), repoAccess: accessMap(repo_access), models: modelMap(models), ...fallbackList(models) };
}

/** The config files that a read of this run found. */
const found = new Set<string>();

/** The text of the file, or undefined with no file. A file that an earlier read of this run found, and that is gone now, cannot be read: it throws. */
export function configText(file: string): string | undefined {
	try {
		const text = readFileSync(file, "utf8");
		found.add(file);
		return text;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
		// Else a removed file would read as "no list", and each repo would pass.
		if (found.has(file)) throw new Error("The file was there at an earlier read, and it is gone now");
		return undefined;
	}
}

/** The config of `file`. No file gives no entry. A bad file gives no entry, also not its good ones, and `error` says the cause. */
export function readConfig(file: string): { config: HostConfig; error?: string } {
	try {
		const text = configText(file);
		return { config: text === undefined ? emptyConfig() : parseConfig(text) };
	} catch (error) {
		return { config: emptyConfig(), error: `${file}: ${error instanceof Error ? error.message : String(error)}` };
	}
}
