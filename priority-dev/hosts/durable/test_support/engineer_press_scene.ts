// The scene of a press on one attention item: the oversight host of route R2a offline (fake route, fake process port, fake notifier, temp store,
// scripted orchestrator), after the steer gate opened one item for its team lead.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as settle } from "node:timers/promises";
import { expect, onTestFinished } from "vitest";
import { fakeNotifier } from "./attention_modules.ts";
import { loadPressItem, type PressDecision } from "./engineer_press_modules.ts";
import { loadAdmitHostInput, loadWaitingWorkReport } from "./host_modules.ts";
import { fakeRoute, loadStartOversightHost, type OversightHost, STEERABLE_READ_OUTPUT } from "./oversight_modules.ts";
import { fakeProcessPort } from "./process_port.ts";
import { SCRIPTED_MODEL } from "./scripted_model.ts";
import { CONTINUE_TEXT, loadReplyAskGate, sessionTextAt, TEAM_LEAD_FILE } from "./steer_gate_modules.ts";
import { type PlannedCall, type SeenStop, steeringModel } from "./steering_model.ts";
import { context, textsOf, waitUntil } from "./transcript_reader.ts";

export const NOW = 1_700_000_000_000;
export const ASKED_TEXT = `${CONTINUE_TEXT} Also run the linter.`;
/** A real wait, for a check that something did not happen: no signal shows that. */
export { settle };

/** An edited continue step: the gate says ASK. */
export const askedSteer = (stop: SeenStop): PlannedCall => ({
	name: "steer_team_lead",
	args: { childId: stop.childId, text: ASKED_TEXT, followsD1: true, stepIds: [1], readingHash: stop.readingHash },
});

export type Item = { childId: string; verdict: string; actionHash: string; readingHash: string; text: string; number: number };

/**
 * One host with one started team lead. Its first stop makes the orchestrator call `plan`, and the call opens one attention item.
 * `lookAgain` shows the orchestrator the same stop once more, and it then calls `again`.
 */
export async function openWithItem(plan: (stop: SeenStop) => PlannedCall = askedSteer, readOutput: object = STEERABLE_READ_OUTPUT, again?: (stop: SeenStop) => PlannedCall) {
	const dir = await mkdtemp(join(tmpdir(), "engineer-press-"));
	const storeFile = join(dir, "store.sqlite");
	const startOversightHost = await loadStartOversightHost();
	const waitingWorkReport = await loadWaitingWorkReport();
	const stops: SeenStop[] = [];
	const model = steeringModel((stop, index) => {
		stops.push(stop);
		return index === 0 ? plan(stop) : again?.(stop);
	});
	const files: Record<string, string> = { [TEAM_LEAD_FILE]: sessionTextAt() };
	const output = structuredClone(readOutput) as Record<string, unknown>;
	const { port } = fakeProcessPort(files, output);
	const fake = fakeRoute();
	const notifications = await fakeNotifier(storeFile);
	// The scenes need a blocked reply: the host runs with the rule orchestrator-reply set to ASK (ADR-0054).
	const gate = await loadReplyAskGate();
	const host = await startOversightHost({ storeFile, model: SCRIPTED_MODEL, models: model.models, route: fake.route, ports: port, notifier: notifications.notifier, now: () => NOW, gate });
	onTestFinished(async () => {
		await host.harness.close(context);
		await rm(dir, { recursive: true, force: true });
	});
	await host.startTeamLead("Fix the reader queue");
	await fake.stop("m4");
	const report = () => waitingWorkReport(storeFile);
	const items = await waitUntil(
		async () => report().attention as Item[],
		(found) => found.length >= 1,
	);
	expect(items, "the steer gate opened one attention item").toHaveLength(1);
	// The orchestrator answers the blocked tool result before the test presses.
	await waitUntil(
		() => textsOf(host.harness, host.orchestratorId, "assistant"),
		(texts) => texts.some((text) => text.startsWith("Tool result:")),
	);
	const lookAgain = async () => (await loadAdmitHostInput())(host.harness, host.orchestratorId, stops[0]!.block, "look-again");
	return { host, fake, files, output, report, storeFile, lookAgain, item: items[0] as Item };
}

export type Opened = Awaited<ReturnType<typeof openWithItem>>;

/** The inputs of the orchestrator that are not a child reading. */
export const otherInputs = (o: Opened) => textsOf(o.host.harness, o.host.orchestratorId, "user").then((texts) => texts.filter((text) => !text.includes("<team-lead-data")));

/** The outcome of one press. A press that throws gives "threw: <message>", so a failing test shows the cause. */
export async function press(host: OversightHost, actionHash: string, decision: PressDecision): Promise<string> {
	const pressItem = await loadPressItem();
	return pressItem(host, actionHash, decision).catch((error: Error) => `threw: ${error.message}`);
}

/**
 * Take the process of the team lead away: the route of the scene refuses each steer until a restart starts the lead.
 * `calls` lists each `restart` and `steer` of the route, in order.
 */
export function stopLead(o: Opened) {
	const { route } = o.fake;
	const steer = route.steer;
	let held = Promise.resolve();
	const lead = {
		running: false,
		restartFails: false,
		refusesSteers: false,
		calls: [] as string[],
		/** Each restart waits until the returned function runs. */
		holdRestarts(): () => void {
			const { promise, resolve } = Promise.withResolvers<void>();
			held = promise;
			return resolve;
		},
	};
	route.running = () => lead.running;
	route.restart = async (childId) => {
		lead.calls.push(`restart ${childId}`);
		await held;
		if (lead.restartFails) throw new Error("fake: the team lead did not start");
		lead.running = true;
	};
	route.steer = async (childId, text) => {
		lead.calls.push(`steer ${childId}`);
		return lead.running && !lead.refusesSteers ? steer(childId, text) : "refused";
	};
	return lead;
}
