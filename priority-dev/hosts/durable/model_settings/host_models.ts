// The models that a host uses, from one place. For each use: the config file of the host, else the command line flag, else the environment variable of the host, else the same variable
// in the .env on the machine of the team leads, else the default. Each value is `provider/modelId`.
import type { ProcessPort } from "../../../core/host_ports.ts";
import { modelRef } from "../conversation_host/orchestrator_model.ts";
import { allRegistryKeyEnvVars } from "../provider_registry/provider_registry.ts";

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

export type ValueSource = "config" | "flag" | "variable" | "env file" | "default";
export type SourcedModel = { model: string; source: ValueSource };
export type HostModelSources = Record<ModelUse, SourcedModel>;

/** `config`: the models of the config file of the host (ADR-0060), which win over each other source. */
export type ModelInput = { config?: Partial<HostModels>; flags?: Partial<HostModels>; env: Settings; machine?: Settings };

/** The model of each use, with its source. An unset or empty value falls through to the next source. A value with no provider throws, and the error names its variable. */
export function hostModelSources(o: ModelInput): HostModelSources {
	const resolve = (use: ModelUse): SourcedModel => {
		const name = MODEL_VARIABLES[use];
		const given: [string | undefined, ValueSource][] = [[o.config?.[use], "config"], [o.flags?.[use], "flag"], [o.env[name], "variable"], [o.machine?.[name], "env file"]];
		const [model, source] = given.find(([value]) => value) ?? [DEFAULT_MODELS[use], "default"];
		try {
			modelRef(model as string);
		} catch (error) {
			throw new Error(`${name}: ${(error as Error).message}`);
		}
		return { model: model as string, source };
	};
	return { orchestrator: resolve("orchestrator"), inspector: resolve("inspector"), stopReader: resolve("stopReader"), teamLead: resolve("teamLead") };
}

/** The models of `sources`, with no sources. */
export function modelsOf(sources: HostModelSources): HostModels {
	return { orchestrator: sources.orchestrator.model, inspector: sources.inspector.model, stopReader: sources.stopReader.model, teamLead: sources.teamLead.model };
}

export const resolveHostModels = (o: ModelInput): HostModels => modelsOf(hostModelSources(o));

// Only the names of the provider keys with a value leave the machine. $1 is the .env file, or empty for the default one.
function keyNamesScript(): string {
	const keyAlternation = allRegistryKeyEnvVars().join("|");
	return `sed -nE 's/^[[:space:]]*(export[[:space:]]+)?(${keyAlternation})=["'"'"']?[^"'"'"'[:space:]].*/\\2/p' "\${1:-$HOME/priority-dev-vision/.env}"`;
}

/**
 * The provider keys that the .env on the machine of the team leads holds, so that a team lead runs any model whose key is there. With none, the
 * OpenRouter key of the default models, so that a start still names the key that is missing.
 */
export async function machineModelKeys(ports: ProcessPort, envFile: string | undefined, home?: string): Promise<string[]> {
	const file = envFile ?? (home === undefined ? "" : `${home}/.env`);
	const run = await ports.run(["bash", "-c", keyNamesScript(), "model-keys", file], { cwd: ".", timeoutMs: 60_000 });
	const names = [...new Set(run.stdout.split("\n").filter((name) => name !== ""))];
	return names.length === 0 ? ["OPENROUTER_API_KEY"] : names;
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
