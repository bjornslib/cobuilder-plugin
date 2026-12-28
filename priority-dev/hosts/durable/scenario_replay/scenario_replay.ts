// Replay one recording: a fresh oversight host with the orchestrator model, a route that starts the recorded team leads without a machine, and no
// process port. The goal is admitted first, then each recorded stop in order. A stop waits until the orchestrator is quiet, so each one is answered
// before the next arrives. The result is what the orchestrator did: its tool calls, its messages, its open attention items, and the tasks it started.

import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { Models } from "@earendil-works/pi-ai/models";
import { type ConversationId, LiveDoc } from "@earendil-works/pi-durable";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { type ConversationEntry, readConversations } from "../conversation_view/conversation_entries.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { modelRef, realModels } from "../conversation_host/orchestrator_model.ts";
import { webAnswerContent } from "../engineer_channels/web_channel.ts";
import { type OversightHost, startOversightHost } from "../team_lead_oversight/oversight_host.ts";
import { replayRoute } from "./replay_route.ts";
import type { Recording } from "./scenario_recording.ts";
import { ENGINEER_ENTRY } from "../engineer_channels/engineer_input.ts";

/** The model of priority-orchestrator: the one that the scenario runs and the launcher use. */
export const PRIORITY_ORCHESTRATOR_MODEL = "openrouter/deepseek/deepseek-v4-pro-0813";
const DEFAULT_IDLE_SECONDS = 20;
const POLL_MS = 250;

/** The orchestrator model: `o.model`; else the first model of the registry that the caller gives (a scripted registry in a test); else the priority model. */
function modelOf(o: ReplayOptions): string {
	if (o.model !== undefined) return o.model;
	const first = o.models?.getModels()[0];
	return first === undefined ? PRIORITY_ORCHESTRATOR_MODEL : `${first.provider}/${first.id}`;
}

export type ReplayOptions = {
	model?: string;
	models?: Models;
	storeFile: string;
	idleSeconds?: number;
	now(): number;
	sleep(ms: number): Promise<void>;
	/** The machine of the team leads. Omitted: no machine, so any call to one fails. */
	ports?: ProcessPort;
};

export type ReplayResult = { toolCalls: string[]; messages: string[]; attention: number; stopsDelivered: number; started: string[] };

/** A replay reaches no machine. A call to one fails, so a replay that tries to reach a team lead does not pass as one that did not. */
const NO_MACHINE: ProcessPort = {
	run: async (argv) => {
		throw new Error(`a replay has no machine, so it cannot run ${argv[0]}`);
	},
};

/** The orchestrator entries that a wait reads. `done` ends the wait before the entries hold still. */
type Done = (entries: ConversationEntry[]) => boolean;

async function entriesOf(host: OversightHost, storeFile: string): Promise<ConversationEntry[]> {
	const { entries } = await readConversations(host, storeFile);
	return entries.get(host.orchestratorId) ?? [];
}

/** True while the orchestrator has a run going. A run in progress is not idle, even while its entries hold still. */
async function running(host: OversightHost): Promise<boolean> {
	const live = await host.harness.snapshot(LiveDoc, Number(host.orchestratorId) as ConversationId, BACKGROUND_CONTEXT);
	return live?.run !== undefined;
}

/**
 * Poll until `done` holds, or until the orchestrator is idle: no run going, and its entries held still for `idleMs`. Either one ends the wait.
 * The clock does not run while a run is going, so a slow model turn is waited for.
 */
async function waitQuiet(host: OversightHost, o: ReplayOptions, idleMs: number, done?: Done): Promise<void> {
	let count = -1;
	let changedAt = o.now();
	for (;;) {
		const entries = await entriesOf(host, o.storeFile);
		if (done?.(entries)) return;
		if (entries.length !== count) {
			count = entries.length;
			changedAt = o.now();
		}
		if (await running(host)) changedAt = o.now();
		if (o.now() - changedAt >= idleMs) return;
		await o.sleep(POLL_MS);
	}
}

async function resultOf(host: OversightHost, o: ReplayOptions, started: string[], stopsDelivered: number): Promise<ReplayResult> {
	const entries = await entriesOf(host, o.storeFile);
	return {
		toolCalls: entries.flatMap((entry) => (entry.kind === "tool-call" && entry.tool !== undefined ? [entry.tool] : [])),
		messages: entries.flatMap((entry) => (entry.kind === "assistant" ? [entry.text] : [])),
		attention: entries.filter((entry) => entry.kind === "attention").length,
		stopsDelivered,
		started,
	};
}

/** Replay `recording` on a fresh host, and give what the orchestrator did. The host is closed on every path. */
export async function replay(recording: Recording, o: ReplayOptions): Promise<ReplayResult> {
	const model = modelOf(o);
	const { route, started } = replayRoute([...new Set(recording.stops.map((stop) => stop.childId))]);
	const host = await startOversightHost({
		storeFile: o.storeFile,
		model,
		models: o.models ?? realModels([modelRef(model)]),
		route,
		ports: o.ports ?? NO_MACHINE,
		notifier: { send: async () => {} },
		now: o.now,
	});
	try {
		const idleMs = (o.idleSeconds ?? DEFAULT_IDLE_SECONDS) * 1000;
		await admitHostInput(host.harness, host.orchestratorId, webAnswerContent(recording.goal), `replay-${recording.name}-goal`, ENGINEER_ENTRY);
		for (const [at, stop] of recording.stops.entries()) {
			const startedOne: Done | undefined = at === 0 ? (entries) => entries.some((entry) => entry.kind === "tool-call" && entry.tool === "start_team_lead") : undefined;
			await waitQuiet(host, o, idleMs, startedOne);
			await admitHostInput(host.harness, host.orchestratorId, stop.text, `replay-${recording.name}-stop-${at}`);
		}
		await waitQuiet(host, o, idleMs);
		return await resultOf(host, o, started, recording.stops.length);
	} finally {
		await host.harness.close(BACKGROUND_CONTEXT);
	}
}
