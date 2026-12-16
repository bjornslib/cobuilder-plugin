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
	/** Arguments for pi after `--mode rpc --session <file>`, such as `--provider` and `--model`. */
	piArgs?: string[];
};

const SCRIPT = readFileSync(new URL("./team_lead_launch.sh", import.meta.url), "utf8");

function checkedNames(kind: string, names: string[]): string[] {
	for (const name of names) if (!SECRET_NAME.test(name)) throw new Error(`${kind} ${JSON.stringify(name)} is not [A-Z][A-Z0-9_]*`);
	return names;
}

/**
 * The argv of one team lead: `bash -c` with a script that puts the vault files of `names` and the model key variables of `modelKeyEnv` into the
 * environment of pi, and nothing else of the vault or the .env, then runs `pi --mode rpc --session <sessionFile>`. The argv holds names and paths, never a value.
 */
export function teamLeadArgv(o: LaunchOptions & { names: string[]; sessionFile: string }): string[] {
	const names = checkedNames("The secret name", o.names);
	const keys = checkedNames("The model key name", o.modelKeyEnv);
	return ["bash", "-c", SCRIPT, "team-lead-launch", o.vaultDir, o.envFile ?? "", o.piPath ?? "pi", o.sessionFile, String(names.length), String(keys.length), ...names, ...keys, ...(o.piArgs ?? [])];
}
