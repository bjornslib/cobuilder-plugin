// The models that a host uses, from one place. For each use: the command line flag, else the environment variable of the host, else the same variable
// in the .env on the machine of the team leads, else the default. Each value is `provider/modelId`.
import type { ProcessPort } from "../../../core/host_ports.ts";
import { modelRef } from "../conversation_host/orchestrator_model.ts";

export const MODEL_VARIABLES = {
	orchestrator: "PRIORITY_ORCHESTRATOR_MODEL",
	inspector: "PRIORITY_INSPECTOR_MODEL",
	stopReader: "PRIORITY_STOP_READER_MODEL",
	teamLead: "PRIORITY_TEAM_LEAD_MODEL",
} as const;

export type ModelUse = keyof typeof MODEL_VARIABLES;
export type HostModels = Record<ModelUse, string>;

export const DEFAULT_MODELS: Readonly<HostModels> = {
	orchestrator: "openrouter/deepseek/deepseek-v4-pro-0813",
	inspector: "openrouter/deepseek/deepseek-v4-pro-0813",
	stopReader: "openrouter/z-ai/glm-5.4",
	teamLead: "openrouter/deepseek/deepseek-v4-pro-0813",
};

type Settings = Record<string, string | undefined>;

/** The model of each use. An unset or empty value falls through to the next source. A value with no provider throws, and the error names its variable. */
export function resolveHostModels(o: { flags?: Partial<HostModels>; env: Settings; machine?: Settings }): HostModels {
	const resolve = (use: ModelUse) => {
		const name = MODEL_VARIABLES[use];
		const model = o.flags?.[use] || o.env[name] || o.machine?.[name] || DEFAULT_MODELS[use];
		try {
			modelRef(model);
		} catch (error) {
			throw new Error(`${name}: ${(error as Error).message}`);
		}
		return model;
	};
	return { orchestrator: resolve("orchestrator"), inspector: resolve("inspector"), stopReader: resolve("stopReader"), teamLead: resolve("teamLead") };
}

// Only the model lines leave the machine, never a key. $1 is the .env file, or empty for the default one.
const MODEL_LINES = `grep -E '^[[:space:]]*(export[[:space:]]+)?PRIORITY_[A-Z_]+_MODEL=' "\${1:-$HOME/priority-dev-vision/.env}"`;

/** The model variables that the .env on the machine of the team leads sets. A machine with no such file or line gives none. */
export async function machineModelSettings(ports: ProcessPort, envFile: string | undefined, home?: string): Promise<Settings> {
	const file = envFile ?? (home === undefined ? "" : `${home}/.env`);
	const run = await ports.run(["bash", "-c", MODEL_LINES, "model-lines", file], { cwd: ".", timeoutMs: 60_000 });
	// grep exits 1 when no line matches, and 2 when there is no file
	if (run.exitCode === 1 || run.exitCode === 2) return {};
	if (run.exitCode !== 0) throw new Error(`the model settings of the team lead machine could not be read: exit ${run.exitCode}`);
	const settings: Settings = {};
	for (const line of run.stdout.split("\n")) {
		const found = /^\s*(?:export\s+)?(PRIORITY_[A-Z_]+_MODEL)=(.*?)\s*$/.exec(line);
		if (found !== null) settings[found[1] as string] = (found[2] as string).replace(/^(["'])(.*)\1$/, "$2");
	}
	return settings;
}

/** The model that a team lead runs: what `given`, the pi arguments of the host, names, else `model`. */
export function teamLeadModel(model: string, given: string[]): string {
	const after = new Map(given.map((arg, at) => [arg, given[at + 1]]));
	const { provider, modelId } = modelRef(model);
	return `${after.get("--provider") ?? provider}/${after.get("--model") ?? modelId}`;
}

/** The pi arguments of a team lead: its provider and model, then `given`. When `given` names a provider or a model, it alone decides. */
export function teamLeadPiArgs(model: string, given: string[]): string[] {
	if (given.includes("--provider") || given.includes("--model")) return given;
	const { provider, modelId } = modelRef(model);
	return ["--provider", provider, "--model", modelId, ...given];
}
