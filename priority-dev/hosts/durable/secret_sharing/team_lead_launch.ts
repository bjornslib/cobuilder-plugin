import { readFileSync } from "node:fs";
import { SECRET_NAME } from "./secret_vault.ts";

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
};

const SCRIPT = readFileSync(new URL("./team_lead_launch.sh", import.meta.url), "utf8");

function checkedNames(kind: string, names: string[]): string[] {
	for (const name of names) if (!SECRET_NAME.test(name)) throw new Error(`${kind} ${JSON.stringify(name)} is not [A-Z][A-Z0-9_]*`);
	return names;
}

/** `bash -c` with a script that puts the vault files of `names` and the model key variables of `modelKeyEnv` into the environment of pi, and nothing else of the vault or the .env, then runs pi with `args`. */
function narrowedArgv(o: LaunchOptions & { names: string[]; args: string[] }): string[] {
	const names = checkedNames("The secret name", o.names);
	const keys = checkedNames("The model key name", o.modelKeyEnv);
	return ["bash", "-c", SCRIPT, "narrowed-launch", o.vaultDir, o.envFile ?? "", o.piPath ?? "pi", String(names.length), String(keys.length), ...names, ...keys, ...o.args];
}

/** The argv of one team lead: the narrowed launch of `pi --mode rpc --session <sessionFile>` with the secrets of `names`. The argv holds names and paths, never a value. */
export function teamLeadArgv(o: LaunchOptions & { names: string[]; sessionFile: string }): string[] {
	return narrowedArgv({ ...o, args: ["--mode", "rpc", "--session", o.sessionFile, ...(o.piArgs ?? [])] });
}

/** The argv of one inspector: the narrowed launch of pi with `args`, the model keys, and no vault secret. */
export function inspectorArgv(o: LaunchOptions, args: string[]): string[] {
	return narrowedArgv({ ...o, names: [], args });
}
