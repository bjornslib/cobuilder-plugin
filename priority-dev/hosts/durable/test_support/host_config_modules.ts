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
