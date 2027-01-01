// `priority read` of a team lead stop, and `priority advance` of its rolling digest, run on the machine of the team leads, from the copy of priority-dev that sits there. The host names the
// model, and the key is the variable of its provider in the .env of that machine. The key never leaves the machine.
import { modelRef } from "../conversation_host/orchestrator_model.ts";
import { allProviders, getProvider } from "../provider_registry/provider_registry.ts";

// Arguments: envFile (empty for the default), provider, endpoint, model, key variable, home (empty for $HOME/priority-dev-vision), then the command of `priority` and its arguments.
const SCRIPT =
	'vision="${6:-$HOME/priority-dev-vision}" && cd "$vision/priority-dev" && set -a && . "${1:-$vision/.env}" && set +a && ' +
	'export LLM_PROVIDER="$2" LLM_BASE_URL="$3" LLM_MODEL="$4" LLM_API_KEY="${!5}" && shift 6 && command="$1" && shift && ' +
	'if [ "$command" = read ]; then set -- --program probes/programs/gepa-armC3s-seeded-budget5-seed7.json "$@"; fi && ' +
	'exec uv run priority "$command" "$@"';

/** The argv wrapper of a process port on the machine of the team leads: it runs `priority` with `model`, and leaves every other program as it is. */
export function stopReaderWrap(model: string, envFile?: string, home?: string): (argv: readonly string[]) => readonly string[] {
	const { provider, modelId } = modelRef(model);
	const settings = getProvider(provider)?.stopReader;
	if (settings === undefined) {
		const supported = allProviders().filter((entry) => entry.stopReader !== undefined).map((entry) => entry.id).join(", ");
		throw new Error(`the stop reader has no provider "${provider}": use ${supported}`);
	}
	const { llmProvider, baseUrl, keyVar } = settings;
	return (argv) => (argv[0] === "priority" ? ["bash", "-c", SCRIPT, "stop-reader", envFile ?? "", llmProvider, baseUrl, modelId, keyVar, home ?? "", ...argv.slice(1)] : argv);
}
