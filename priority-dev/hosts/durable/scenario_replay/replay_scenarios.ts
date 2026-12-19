// Replay recordings from the command line: `node replay_scenarios.ts <recording file>... [--scenarios <dir>]`. Each recording is replayed with the real
// orchestrator model, and the checks of its scenario run over the replay. The scenario of a recording is `<name>.json` in priority-dev/scenarios/, or in
// the folder that --scenarios names. It prints one line for each recording, and exits 1 when a replay fails.

import { mkdtemp, readFile, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { parseScenario } from "../scenario_run/scenario_types.ts";
import { checkReplay, type ReplayCheck } from "./replay_checks.ts";
import { readRecording, type Recording } from "./scenario_recording.ts";
import type { ReplayResult } from "./scenario_replay.ts";

const USAGE = "usage: node replay_scenarios.ts <recording file>... [--scenarios <dir>]";
const SCENARIOS_DIR = fileURLToPath(new URL("../../../scenarios/", import.meta.url));

/** One line for a recording: its verdict, whether its tool calls equal the recorded ones, the team leads, the failed checks, and the skipped checks. */
export function replayLine(recording: Recording, replayed: ReplayResult, outcome: ReplayCheck): string {
	const same = replayed.toolCalls.length === recording.toolCalls.length && replayed.toolCalls.every((tool, at) => tool === recording.toolCalls[at]);
	const failing = outcome.checks.filter((item) => !item.ok).map((item) => item.detail);
	const skipped = outcome.skipped.map((item) => `${JSON.stringify(item.check)} (${item.reason})`);
	return [
		`${outcome.passed ? "PASS" : "FAIL"} ${recording.name}`,
		`tool calls ${same ? "equal" : "not equal"} to the recording`,
		`team leads started ${outcome.teamLeads.started}, recorded ${outcome.teamLeads.recorded}`,
		`failed: ${failing.join("; ") || "none"}`,
		`skipped: ${skipped.join("; ") || "none"}`,
	].join(" | ");
}

function sleep(ms: number): Promise<void> {
	const { promise, resolve } = Promise.withResolvers<void>();
	setTimeout(resolve, ms);
	return promise;
}

/** One replay on a store of its own, removed when the replay ends. The host modules load here, so a usage error loads none of them. */
async function replayRecording(recording: Recording): Promise<ReplayResult> {
	const dir = await mkdtemp(join(tmpdir(), "replay-store-"));
	try {
		// The same hook as web_page_host.ts: the files of core/policy_execution import each other with no `.ts` ending, which plain Node does not resolve.
		register(
			'data:text/javascript,export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(/^\\.\\.?\\//.test(s))return n(s+".ts",c);throw e}}',
		);
		const { replay } = await import("./scenario_replay.ts");
		return await replay(recording, { storeFile: join(dir, "store.sqlite"), now: Date.now, sleep });
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

async function main(): Promise<number> {
	const { values, positionals } = parseArgs({ options: { scenarios: { type: "string" } }, allowPositionals: true });
	if (positionals.length === 0) {
		console.error(USAGE);
		return 2;
	}
	const scenarios = values.scenarios ?? SCENARIOS_DIR;
	let failed = false;
	for (const file of positionals) {
		const recording = await readRecording(file);
		const scenario = parseScenario(JSON.parse(await readFile(join(scenarios, `${recording.name}.json`), "utf8")));
		const replayed = await replayRecording(recording);
		const outcome = await checkReplay(recording, replayed, scenario.expect);
		console.log(replayLine(recording, replayed, outcome));
		failed ||= !outcome.passed;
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
