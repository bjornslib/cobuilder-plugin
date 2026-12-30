import type { ProcessPort } from "../../../core/host_ports.ts";
import type { CodingHarnessAdapter } from "../coding_harness/coding_harness.ts";
import { type LaunchOptions, modelListArgv } from "../secret_sharing/team_lead_launch.ts";

const LIST_TIMEOUT_MS = 120_000;

/**
 * Throws unless a model list holds the exact `model`: the list of the coding harness, else the second list that the adapter names for it.
 * The first list runs through `launch`, with the secrets of `names`, because the harness lists only models that it has a key for. The second
 * one runs with no key, and `harnessListOnly` leaves it out. A list that fails throws too. `outcome` says in the error what did not happen.
 */
export async function checkModel(o: { ports: ProcessPort; codingHarness: CodingHarnessAdapter; model: string; launch?: LaunchOptions; names: string[]; outcome?: string; harnessListOnly?: boolean }): Promise<void> {
	const { codingHarness, model, outcome = "nothing started" } = o;
	const listed = async (argv: string[]) => {
		const failed = (why: string) => new Error(`The model list could not be read to check ${model}, so ${outcome}: ${why}`);
		const run = await o.ports.run(argv, { cwd: ".", timeoutMs: LIST_TIMEOUT_MS }).catch((error: unknown) => {
			throw failed(String(error));
		});
		if (run.exitCode !== 0) throw failed(`exit ${run.exitCode} ${run.stderr.trim().slice(-300)}`);
		return codingHarness.modelListed(run.stdout, model);
	};
	const first = o.launch === undefined ? [codingHarness.program, ...codingHarness.modelListArgs()] : modelListArgv({ ...o.launch, codingHarness, names: o.names });
	if (await listed(first)) return;
	const second = o.harnessListOnly ? undefined : codingHarness.providerListCommand(model);
	if (second !== undefined && (await listed(second))) return;
	throw new Error(`No model list holds ${model}, so ${outcome}`);
}
