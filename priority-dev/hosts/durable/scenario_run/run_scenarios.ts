// Run scenarios from the command line: `node run_scenarios.ts <name|file>... --out <dir>`. A bare name loads priority-dev/scenarios/<name>.json, and a path loads that file.
// It writes a report for each scenario, prints one line for each, and exits 1 when a scenario fails. Each run gets its own jobs folder on the studio.
// PRIORITY_VAULT_DIR moves the vault folder of the runner and its host; the .env with the model key is read from its parent folder.

import { createServer, type AddressInfo } from "node:net";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { runScenario } from "./scenario_run.ts";
import { productionPorts } from "./scenario_ports.ts";
import { writeReport } from "./scenario_report.ts";
import { writeRecording } from "../scenario_replay/scenario_recording.ts";
import { REMOTE_HOME } from "./scenario_remote.ts";
import { parseScenario, type Scenario, type ScenarioResult } from "./scenario_types.ts";

const USAGE = "usage: node run_scenarios.ts <name|file>... --out <dir>";
const SCENARIOS_DIR = fileURLToPath(new URL("../../../scenarios/", import.meta.url));

/** A port that is free on loopback now. The host binds it a moment later. */
async function freePort(): Promise<number> {
	const server = createServer();
	const listening = Promise.withResolvers<number>();
	server.once("error", listening.reject);
	server.listen(0, "127.0.0.1", () => listening.resolve((server.address() as AddressInfo).port));
	const port = await listening.promise;
	const closed = Promise.withResolvers<void>();
	server.close(() => closed.resolve());
	await closed.promise;
	return port;
}

async function loadScenario(target: string): Promise<Scenario> {
	const file = /^[a-z0-9-]+$/.test(target) ? `${SCENARIOS_DIR}${target}.json` : resolve(target);
	return parseScenario(JSON.parse(await readFile(file, "utf8")));
}

async function runOne(scenario: Scenario, out: string): Promise<ScenarioResult> {
	const runId = `${scenario.name}-${new Date().toISOString().replace(/[:.]/g, "-")}`;
	const jobsRoot = `${REMOTE_HOME}/scenario-jobs/${runId}`;
	const result = await runScenario(scenario, { jobsRoot, port: await freePort(), ports: await productionPorts(jobsRoot) });
	const paths = await writeReport(result, out);
	if (result.recording !== undefined) await writeRecording(result.recording, out);
	const verdict = result.passed ? "PASS" : "FAIL";
	console.log(`${verdict} ${result.name} stopped=${result.stopped} cost=$${result.costUsd.toFixed(2)} minutes=${result.minutes.toFixed(1)} report=${paths.markdown}`);
	return result;
}

async function main(): Promise<number> {
	const { values, positionals } = parseArgs({ options: { out: { type: "string" } }, allowPositionals: true });
	if (positionals.length === 0 || values.out === undefined) {
		console.error(USAGE);
		return 2;
	}
	let failed = false;
	for (const target of positionals) {
		const result = await runOne(await loadScenario(target), values.out);
		failed ||= !result.passed;
	}
	return failed ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	main().then(
		(code) => process.exit(code),
		(error: unknown) => {
			console.error(error instanceof Error ? error.message : String(error));
			process.exit(1);
		},
	);
}
