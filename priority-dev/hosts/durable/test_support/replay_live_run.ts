import { join } from "node:path";
import { expect } from "vitest";
import { readConversations } from "../conversation_view/conversation_entries.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { webAnswerContent } from "../engineer_channels/web_channel.ts";
import type { Recording } from "../scenario_replay/scenario_recording.ts";
import type { RunView } from "../scenario_run/scenario_checks.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { fakeNotifier } from "./attention_modules.ts";
import { loadRecordingOf } from "./replay_modules.ts";
import { replayModel } from "./replay_model.ts";
import { fakeProcessPort } from "./process_port.ts";
import { loadStartOversightHost, fakeRoute } from "./oversight_modules.ts";
import { SCRIPTED_MODEL } from "./scripted_model.ts";
import { CHILD_ID, sessionTextAt, TEAM_LEAD_FILE } from "./steer_gate_modules.ts";
import { context, waitUntil } from "./transcript_reader.ts";

// A live-like run for the replay tests: a host with a fake route and a fake machine, a goal that the orchestrator answers by starting one team
// lead, and one stop of that team lead. The run is recorded by `recordingOf` from the entries of the host, as a scenario run records it.
// Its entries count 4 after the goal (input, start call, tool result, answer) and 6 after the stop (input, answer).

const NOW = 1_700_000_000_000;
const LEAF = "m4";
const GOAL_ENTRIES = 4;
const STOP_ENTRIES = 6;

async function entryCount(host: OversightHost, storeFile: string): Promise<number> {
	const { entries } = await readConversations(host, storeFile);
	return entries.get(host.orchestratorId)?.length ?? 0;
}

async function settle(host: OversightHost, storeFile: string, count: number): Promise<void> {
	const seen = await waitUntil(
		() => entryCount(host, storeFile),
		(n) => n >= count,
	);
	expect(seen, `the orchestrator holds ${count} entries`).toBeGreaterThanOrEqual(count);
}

/** The recording of a live-like run of `goal` in the folder `dir`: its orchestrator started one team lead, and that team lead stopped once. */
export async function recordLiveRun(name: string, goal: string, dir: string): Promise<Recording> {
	const startOversightHost = await loadStartOversightHost();
	const recordingOf = await loadRecordingOf();
	const storeFile = join(dir, "store.sqlite");
	const model = replayModel((task) => [{ name: "start_team_lead", args: { task } }]);
	const fake = fakeRoute();
	const { port } = fakeProcessPort({ [TEAM_LEAD_FILE]: sessionTextAt() });
	const notifications = await fakeNotifier(storeFile);
	const host = await startOversightHost({ storeFile, model: SCRIPTED_MODEL, models: model.models, route: fake.route, ports: port, notifier: notifications.notifier, now: () => NOW });
	try {
		await admitHostInput(host.harness, host.orchestratorId, webAnswerContent(goal), `live-${name}-goal`);
		await settle(host, storeFile, GOAL_ENTRIES);
		await fake.stop(LEAF, CHILD_ID);
		await settle(host, storeFile, STOP_ENTRIES);
		const { summaries, entries } = await readConversations(host, storeFile);
		const view: RunView = {
			conversations: summaries.map((summary) => ({ id: summary.id, kind: summary.kind, entries: entries.get(summary.id) ?? [] })),
			state: { attention: [] },
			jobDirs: [],
		};
		return recordingOf({ name, goal }, view);
	} finally {
		await host.harness.close(context);
	}
}
