import type { ProcessPort } from "../../../core/host_ports.ts";
import type { CodingHarnessAdapter } from "../coding_harness/coding_harness.ts";
import type { LaunchOptions } from "../secret_sharing/team_lead_launch.ts";
import { exportOf } from "./host_modules.ts";

/**
 * The pinned contract of host_config/config_file.ts (slice 34, A GitHub link of a mapped repo is enough, ADR-0066).
 *
 * `parseConfig(text)` reads the YAML of the config file of the host: `version: 1` and `repo_access`, a map of `owner/name` to a list of vault names.
 *   The schema is closed. It throws, and the error names the unknown field or the bad value. A key of `repoAccess` is `owner/name` in lower case.
 * `readConfig(file)`: no file gives an empty map and no error. A bad file gives an empty map and an error that says the cause.
 *
 * team_lead_oversight/oversight_host.ts: `startOversightHost` takes `configFile?: string`, and reads that file at each start of a team lead.
 */
export type HostConfig = { version: 1; repoAccess: ReadonlyMap<string, string[]> };
export type ParseConfig = (text: string) => HostConfig;
export type ReadConfig = (file: string) => { config: HostConfig; error?: string };

export const loadParseConfig = () => exportOf<ParseConfig>("../host_config/config_file.ts", "parseConfig");
export const loadReadConfig = () => exportOf<ReadConfig>("../host_config/config_file.ts", "readConfig");

/**
 * The pinned contract of slice 17, One config file sets the models, and the page edits it (ADR-0060).
 *
 * host_config/config_file.ts: the same `parseConfig` also reads `repos` (a list of owner/name, default empty) and `models`
 *   (`orchestrator`, `team_lead`, `sub_agent`, each `provider/modelId`; in the result `teamLead` and `subAgent`; a field that the file does not set is absent).
 *   An unknown field inside `models` is refused too. An error names the field and never echoes the value.
 * host_config/config_source.ts: `openConfigSource({ file, changesFile, now })`.
 *   `read()`: the config, a hash of the bytes of the file, and `error` for a bad file. No file gives no value and no error.
 *   `save(next, baseHash)`: writes `next.models` (an absent field is removed from the file) and `next.repos`. It does not rewrite `repo_access` or a comment.
 *     "changed": the file is no longer the one of `baseHash`. "refused": the file is bad, or `next` is not a valid config. Both write nothing.
 *     "saved": a temporary file replaces the file, and `changesFile` gets one JSON line.
 *   `changes(limit)`: the newest first. `changed` names each model field that differs, and "repos".
 * host_config/model_check.ts: `openModelCheck({ ports, codingHarness, launch?, env })` gives `(field, model) => Promise<cause or null>`.
 *   `teamLead` and `subAgent`: the model list of slice 12 on the team lead machine, with the model keys only. `orchestrator`: the provider is nvidia,
 *   openrouter, or ollama, and `env` holds its key.
 */
export type ModelField = "orchestrator" | "teamLead" | "subAgent";
export type FullConfig = { version: 1; repos: string[]; repoAccess: ReadonlyMap<string, string[]>; models: Partial<Record<ModelField, string>> };
export type ConfigRead = { config: FullConfig; hash: string; error?: string };
export type ConfigChange = { time: number; author: "engineer"; changed: string[] };
export type ConfigSource = {
	read(): ConfigRead;
	save(next: FullConfig, baseHash: string, refused?: (cause: string) => void): "saved" | "changed" | "refused";
	changes(limit: number): ConfigChange[];
};
export type OpenConfigSource = (o: { file: string; changesFile: string; now(): number }) => ConfigSource;
export type ModelCheck = (field: ModelField, model: string) => Promise<string | null>;
export type OpenModelCheck = (o: {
	ports: ProcessPort;
	codingHarness: CodingHarnessAdapter;
	launch?: LaunchOptions;
	env: Record<string, string | undefined>;
}) => ModelCheck;

export const loadOpenConfigSource = () => exportOf<OpenConfigSource>("../host_config/config_source.ts", "openConfigSource");
export const loadOpenModelCheck = () => exportOf<OpenModelCheck>("../host_config/model_check.ts", "openModelCheck");

/** Slice 18, host_config/repo_list.ts: it throws when the repo list, or a bad file, refuses `repo`. A repo of `repo_access` counts as listed. */
export type AssertRepoListed = (read: ConfigRead, repo: { owner: string; name: string }) => void;
export const loadAssertRepoListed = () => exportOf<AssertRepoListed>("../host_config/repo_list.ts", "assertRepoListed");
