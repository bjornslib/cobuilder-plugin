import { readFileSync } from "node:fs";
import { posix } from "node:path";
import { SECRET_NAME } from "./secret_vault.ts";
import { teamLeadAgentDir } from "../team_lead_sandbox/team_lead_sandbox.ts";

/** The optional bubblewrap settings for one team lead. `writable` folders are bound read-write: a team lead of a repo gets its mirror. */
export type SandboxSetting = { readOnly: string[]; nvmDir: string; agentTemplateDir: string; writable?: string[] };

/** What a launch needs besides the secrets of one team lead: where the vault is, which model key variables to pass, and which pi to run. */
export type LaunchOptions = {
	vaultDir: string;
	modelKeyEnv: string[];
	/** The dotenv file that holds the model keys. Default `$HOME/priority-dev-vision/.env` on the team lead machine. */
	envFile?: string;
	/** The real pi program. Default `pi`. */
	piPath?: string;
	/** Arguments for pi after `--mode rpc --session <file>` of a team lead, such as `--provider` and `--model`. An inspector does not use them. */
	piArgs?: string[];
	sandbox?: SandboxSetting;
};

const SCRIPT = readFileSync(new URL("./team_lead_launch.sh", import.meta.url), "utf8");
/** The Pi extension that gives a team lead its `board` tool. The script writes this text into the agent folder of the lead. */
const BOARD_EXTENSION = readFileSync(new URL("../../../team_lead_extension/priority-board.ts", import.meta.url), "utf8");

const boardExtensionFile = (sessionFile: string) => posix.join(teamLeadAgentDir(sessionFile), "extensions", "priority-board.ts");

function checkedNames(kind: string, names: string[]): string[] {
	for (const name of names) if (!SECRET_NAME.test(name)) throw new Error(`${kind} ${JSON.stringify(name)} is not [A-Z][A-Z0-9_]*`);
	return names;
}

/**
 * `bash -c` with a script that puts the vault files of `names` into the environment of pi, then runs pi. The model key variables of
 * `modelKeyEnv` go there too, except for a team lead with the board extension: its provider keys go on a pipe (file descriptor 3).
 */
function narrowedArgv(o: LaunchOptions & { names: string[]; args: string[]; workDir?: string; sessionFile?: string; folder?: string; inspector?: boolean; extensionFile?: string }): string[] {
	const names = checkedNames("The secret name", o.names);
	const keys = checkedNames("The model key name", o.modelKeyEnv);
	const sandbox = o.sandbox;
	if (o.inspector && o.folder === undefined) throw new Error("An inspector needs a folder");
	if (sandbox !== undefined && !o.inspector && (o.workDir === undefined || o.sessionFile === undefined)) throw new Error("A sandboxed team lead needs a work folder and session file");
	const metadata = sandbox === undefined
		? o.inspector ? ["3", o.folder as string] : ["0"]
		: [
				o.inspector ? "2" : "1",
				String(sandbox.readOnly.length),
				...sandbox.readOnly,
				String((sandbox.writable ?? []).length),
				...(sandbox.writable ?? []),
				sandbox.nvmDir,
				sandbox.agentTemplateDir,
				o.inspector ? "" : teamLeadAgentDir(o.sessionFile as string),
				o.inspector ? o.folder as string : o.workDir as string,
				o.inspector ? "" : o.sessionFile as string,
			];
	const extension = o.extensionFile === undefined ? ["", ""] : [o.extensionFile, BOARD_EXTENSION];
	const [mode, ...settings] = metadata as [string, ...string[]];
	return ["bash", "-c", SCRIPT, "narrowed-launch", o.vaultDir, o.envFile ?? "", o.piPath ?? "pi", String(names.length), String(keys.length), mode, ...extension, ...settings, ...names, ...keys, ...o.args];
}

/**
 * The argv of one team lead: the narrowed launch of `pi --mode rpc --session <sessionFile>` with the secrets of `names`.
 * A sandboxed lead gets the board extension in its own agent folder, where its Pi finds it. A lead with no sandbox uses the agent folder
 * of the machine, so with `boardExtension` its Pi is given the file with `-e`, and no other Pi session on the machine gets the tool.
 */
export function teamLeadArgv(o: LaunchOptions & { names: string[]; sessionFile: string; workDir?: string; boardExtension?: boolean }): string[] {
	const extensionFile = o.sandbox !== undefined || o.boardExtension === true ? boardExtensionFile(o.sessionFile) : undefined;
	const flags = o.sandbox !== undefined ? ["--tools", "+grep,+find,+ls"] : extensionFile === undefined ? [] : ["-e", extensionFile];
	return narrowedArgv({ ...o, extensionFile, args: ["--mode", "rpc", "--session", o.sessionFile, ...flags, ...(o.piArgs ?? [])] });
}

export function inspectorArgv(o: LaunchOptions, args: string[], folder: string): string[] {
	return narrowedArgv({ ...o, names: [], args, inspector: true, folder });
}

/**
 * The argv of one git command in a bubblewrap run (mode 4 of the script): the named vault secrets as environment, and `writable` and `workDir`
 * bound read-write. Nothing else of the host is bound. The program is `git`, and `args` are its arguments.
 */
export function gitArgv(o: { vaultDir: string; names: string[]; writable: string[]; workDir: string; args: string[] }): string[] {
	const names = checkedNames("The secret name", o.names);
	// The metadata of mode 4: no read-only path, the writable paths, then nvm, template, agent (not used by git), the work folder, and no session.
	return ["bash", "-c", SCRIPT, "narrowed-launch", o.vaultDir, "", "git", String(names.length), "0", "4", "", "", "0", String(o.writable.length), ...o.writable, "", "", "", o.workDir, "", ...names, ...o.args];
}
