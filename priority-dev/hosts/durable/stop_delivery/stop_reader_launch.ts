// `priority read` of a team lead stop, and `priority advance` of its rolling digest, run on the machine of the team leads, from the copy of priority-dev that sits there. The host names the
// model, and the key is the variable of its provider in the .env of that machine. The key never leaves the machine.
import { modelRef } from "../conversation_host/orchestrator_model.ts";

/** The settings of `priority read` for each provider of the host: its LLM_PROVIDER, its endpoint, and its key variable. */
const READER_PROVIDERS: Record<string, readonly [provider: string, baseUrl: string, keyVariable: string]> = {
	openrouter: ["openrouter", "https://openrouter.ai/api/v1", "OPENROUTER_API_KEY"],
	nvidia: ["nvidia_nim", "https://integrate.api.nvidia.com/v1", "NVIDIA_API_KEY"],
	// priority read has no ollama provider: its OpenAI-compatible provider, pointed at Ollama Cloud, does the same
	ollama: ["inception", "https://ollama.com/v1", "OLLAMA_API_KEY"],
};

// Arguments: envFile (empty for the default), provider, endpoint, model, key variable, home (empty for $HOME/priority-dev-vision), then the command of `priority` and its arguments.
const SCRIPT =
	'vision="${6:-$HOME/priority-dev-vision}" && cd "$vision/priority-dev" && set -a && . "${1:-$vision/.env}" && set +a && ' +
	'export LLM_PROVIDER="$2" LLM_BASE_URL="$3" LLM_MODEL="$4" LLM_API_KEY="${!5}" && shift 6 && command="$1" && shift && ' +
	'if [ "$command" = read ]; then set -- --program probes/programs/gepa-armC3s-seeded-budget5-seed7.json "$@"; fi && ' +
	'exec uv run priority "$command" "$@"';

/** The argv wrapper of a process port on the machine of the team leads: it runs `priority` with `model`, and leaves every other program as it is. */
export function stopReaderWrap(model: string, envFile?: string, home?: string): (argv: readonly string[]) => readonly string[] {
	const { provider, modelId } = modelRef(model);
	const settings = READER_PROVIDERS[provider];
	if (settings === undefined) throw new Error(`the stop reader has no provider "${provider}": use ${Object.keys(READER_PROVIDERS).join(", ")}`);
	const [llmProvider, baseUrl, keyVariable] = settings;
	return (argv) => (argv[0] === "priority" ? ["bash", "-c", SCRIPT, "stop-reader", envFile ?? "", llmProvider, baseUrl, modelId, keyVariable, home ?? "", ...argv.slice(1)] : argv);
}
