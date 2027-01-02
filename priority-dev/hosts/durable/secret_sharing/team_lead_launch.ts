import { existsSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import type { CodingHarnessAdapter, HarnessCommand } from "../coding_harness/coding_harness.ts";
import type { AccessMode } from "../goal_delivery/launch_spec.ts";
import { CLAUDE_SDK_STRIPPED_ENV_VARS, type ClaudeSdkLaunchMounts, resolveClaudeSdkLaunch } from "../provider_registry/claude_sdk_auth.ts";
import { allRegistryKeyEnvVars, getProvider, keyVarToProviderMap } from "../provider_registry/provider_registry.ts";
import { SECRET_NAME } from "./secret_vault.ts";
import { teamLeadAgentDir } from "../team_lead_sandbox/team_lead_sandbox.ts";

const GITHUB_TOKEN_NAMES = new Set(["GITHUB_PERSONAL_ACCESS_TOKEN", "GH_TOKEN", "GITHUB_TOKEN"]);

/** The optional bubblewrap settings for one team lead. `writable` folders are bound read-write. */
export type SandboxSetting = { readOnly: string[]; nvmDir: string; agentTemplateDir: string; writable?: string[] };

/** What a launch needs besides the secrets of one team lead: where the vault is, which model key variables to pass, and which program to run. */
export type LaunchOptions = {
	vaultDir: string;
	modelKeyEnv: string[];
	/** The dotenv file that holds the model keys. Default `$HOME/priority-dev-vision/.env` on the team lead machine. */
	envFile?: string;
	/** The real program of the coding harness. Default: the program that the harness names. */
	piPath?: string;
	/** Arguments for the coding harness after its session arguments, such as a tool list. An inspector does not use them. */
	piArgs?: string[];
	sandbox?: SandboxSetting;
	/** Optional Anthropic 1P Claude SDK mounts (`roExecutablePath` and `rwClaudeConfigDir`). */
	claudeSdk?: ClaudeSdkLaunchMounts;
};

/** The environment variable that marks each process of one team lead. Its value is the childId. */
export const TEAM_LEAD_MARK = "PRIORITY_TEAM_LEAD";

const SCRIPT = readFileSync(new URL("./team_lead_launch.sh", import.meta.url), "utf8");
const ROLE_PROMPT = readFileSync(new URL("../../../agents/team_lead.md", import.meta.url), "utf8");

function scriptWithPreamble(o: { childId?: string; claudeSdk?: ClaudeSdkLaunchMounts } = {}): string {
	const registryKeys = allRegistryKeyEnvVars().join(" ");
	const keyProviders = JSON.stringify(keyVarToProviderMap()).replaceAll("'", `'\\''`);
	const claudeSdkVars =
		o.claudeSdk === undefined
			? []
			: [
					`PRIORITY_CLAUDE_SDK_EXEC='${o.claudeSdk.roExecutablePath.replaceAll("'", `'\\''`)}'`,
					`PRIORITY_CLAUDE_SDK_CONFIG_DIR='${o.claudeSdk.rwClaudeConfigDir.replaceAll("'", `'\\''`)}'`,
					`PRIORITY_CLAUDE_SDK_STRIP_VARS='${CLAUDE_SDK_STRIPPED_ENV_VARS.join(" ")}'`,
				];
	const lines = [
		`PRIORITY_REGISTRY_KEYS='${registryKeys}'`,
		`PRIORITY_REGISTRY_KEY_PROVIDERS='${keyProviders}'`,
		...claudeSdkVars,
		...(o.childId === undefined ? [] : [`export ${TEAM_LEAD_MARK}='${o.childId.replaceAll("'", `'\\''`)}'`]),
		SCRIPT,
	];
	return lines.join("\n");
}

function checkedNames(kind: string, names: string[]): string[] {
	for (const name of names) if (!SECRET_NAME.test(name)) throw new Error(`${kind} ${JSON.stringify(name)} is not [A-Z][A-Z0-9_]*`);
	return names;
}

/**
 * `bash -c` with a script that puts the vault files of `names` into the environment of the program, then runs it. The model key variables of
 * `modelKeyEnv` go there too, except for a team lead with the board extension: its provider keys go on a pipe (file descriptor 3).
 * The script writes each of `files` before the program starts.
 */
function narrowedArgv(o: LaunchOptions & { names: string[]; args: string[]; codingHarness: CodingHarnessAdapter; files: HarnessCommand["files"]; workDir?: string; sessionFile?: string; folder?: string; inspector?: boolean; childId?: string; readOnlyWorkDir?: boolean; access?: AccessMode }): string[] {
	const readOnlyWork = o.readOnlyWorkDir === true || o.access === "read";
	const names = checkedNames("The secret name", readOnlyWork ? o.names.filter((name) => !GITHUB_TOKEN_NAMES.has(name)) : o.names);
	const keys = checkedNames("The model key name", o.modelKeyEnv);
	const sandbox = o.sandbox;
	const files = o.files.flatMap(({ path, text }) => [path, text]);
	if (o.inspector && o.folder === undefined) throw new Error("An inspector needs a folder");
	if (sandbox !== undefined && !o.inspector && (o.workDir === undefined || o.sessionFile === undefined)) throw new Error("A sandboxed team lead needs a work folder and session file");
	const readOnly = sandbox === undefined ? [] : o.claudeSdk === undefined ? sandbox.readOnly : [...sandbox.readOnly, o.claudeSdk.roExecutablePath];
	const writable = sandbox === undefined ? [] : o.claudeSdk === undefined ? (sandbox.writable ?? []) : [...(sandbox.writable ?? []), o.claudeSdk.rwClaudeConfigDir];
	const metadata = sandbox === undefined
		? o.inspector ? ["3", o.folder as string] : ["0"]
		: [
				o.inspector ? "2" : readOnlyWork ? "5" : "1",
				String(readOnly.length),
				...readOnly,
				String(writable.length),
				...writable,
				sandbox.nvmDir,
				sandbox.agentTemplateDir,
				o.inspector ? "" : teamLeadAgentDir(o.sessionFile as string),
				o.inspector ? o.folder as string : o.workDir as string,
				o.inspector ? "" : o.sessionFile as string,
			];
	const [mode, ...settings] = metadata as [string, ...string[]];
	const script = scriptWithPreamble({ childId: o.childId, claudeSdk: o.claudeSdk });
	return ["bash", "-c", script, "narrowed-launch", o.vaultDir, o.envFile ?? "", o.piPath ?? o.codingHarness.program, String(names.length), String(keys.length), mode, o.codingHarness.agentDirVariable, String(o.files.length), ...files, ...settings, ...names, ...keys, ...o.args];
}

function resolveAutoClaudeSdk(o: {
	claudeSdk?: ClaudeSdkLaunchMounts;
	sandbox?: SandboxSetting;
	codingHarness: CodingHarnessAdapter;
	model?: string;
	piArgs?: string[];
	sessionFile: string;
}): ClaudeSdkLaunchMounts | undefined {
	if (o.claudeSdk !== undefined) return o.claudeSdk;
	if (o.sandbox === undefined) return undefined;
	const chosen = o.codingHarness.modelOf(o.model ?? "", o.piArgs ?? []);
	const slash = chosen.indexOf("/");
	if (slash <= 0) return undefined;
	if (getProvider(chosen.slice(0, slash))?.authKind !== "claude_sdk_token") return undefined;
	const configPath = posix.join(o.sandbox.agentTemplateDir, "claude-sdk.json");
	if (!existsSync(configPath)) return undefined;
	return resolveClaudeSdkLaunch({ claudeSdkConfigPath: configPath, jobDir: posix.dirname(posix.dirname(o.sessionFile)) }).mounts;
}

/**
 * The argv of one team lead: the narrowed launch of the coding harness's lead command with the secrets of `names`.
 * A sandboxed lead gets the board extension in its own agent folder, where its harness finds it. A lead with no sandbox uses the agent folder
 * of the machine, so with `boardExtension` its harness is given the file on its command line, and no other session on the machine gets the tool.
 */
export function teamLeadArgv(o: LaunchOptions & { names: string[]; sessionFile: string; workDir?: string; boardExtension?: boolean; codingHarness: CodingHarnessAdapter; model?: string; subAgentModel?: string; readOnlyWorkDir?: boolean; access?: AccessMode }): string[] {
	const codingHarness = o.codingHarness;
	const sandboxed = o.sandbox !== undefined;
	const claudeSdk = resolveAutoClaudeSdk(o);
	const command = codingHarness.leadCommand({
		sessionFile: o.sessionFile,
		agentDir: teamLeadAgentDir(o.sessionFile),
		model: o.model ?? "",
		extraArgs: o.piArgs ?? [],
		sandboxed,
		board: sandboxed || o.boardExtension === true,
		rolePrompt: ROLE_PROMPT,
		subAgentModel: o.subAgentModel,
	});
	// The session file of a team lead has its childId as its name.
	return narrowedArgv({ ...o, ...(claudeSdk === undefined ? {} : { claudeSdk }), codingHarness, files: command.files, args: command.args, childId: posix.parse(o.sessionFile).name });
}

/**
 * The argv of the model list of the harness: the narrowed launch of a team lead with no sandbox and no file, so no extension that a lead wrote runs.
 * With an nvm folder, node comes from there, as it does for the lead: an ssh connection has no node on its PATH.
 */
export function modelListArgv(o: LaunchOptions & { names: string[]; codingHarness: CodingHarnessAdapter }): string[] {
	const list = [o.piPath ?? o.codingHarness.program, ...o.codingHarness.modelListArgs()];
	const [piPath, ...args] = o.sandbox === undefined ? list : ["bash", "-c", '. "$1/nvm.sh"; shift; exec "$@"', "inner", o.sandbox.nvmDir, ...list];
	return narrowedArgv({ ...o, piPath, sandbox: undefined, files: [], args });
}

export function inspectorArgv(o: LaunchOptions & { codingHarness: CodingHarnessAdapter }, args: string[], folder: string): string[] {
	return narrowedArgv({ ...o, codingHarness: o.codingHarness, names: [], files: [], args, inspector: true, folder });
}

/**
 * The argv of one git command in a bubblewrap run (mode 4 of the script): the named vault secrets as environment, `readOnly` bound read-only, and
 * `writable` and `workDir` bound read-write. Nothing else of the host is bound, apart from the system folders. The program is `git`, and `args` are
 * its arguments.
 */
export function gitArgv(o: { vaultDir: string; names: string[]; readOnly: string[]; writable: string[]; workDir: string; args: string[] }): string[] {
	const names = checkedNames("The secret name", o.names);
	// The metadata of mode 4: no agent folder variable and no file, the read-only paths, the writable paths, then nvm, template, agent (not used by
	// git), the work folder, and no session.
	return ["bash", "-c", scriptWithPreamble(), "narrowed-launch", o.vaultDir, "", "git", String(names.length), "0", "4", "", "0", String(o.readOnly.length), ...o.readOnly, String(o.writable.length), ...o.writable, "", "", "", o.workDir, "", ...names, ...o.args];
}
