// A real oversight host with a model that makes the tool calls of a script: the scene of the tests of the refused call guard of the orchestrator.
import { createModels } from "@earendil-works/pi-ai/models";
import { expect } from "vitest";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { type OversightHost, type OversightHostOptions, startOversightHost } from "../team_lead_oversight/oversight_host.ts";
import { fakeNotifier } from "./attention_modules.ts";
import { fakeRoute, STEERABLE_READ_OUTPUT } from "./oversight_modules.ts";
import { fakeProcessPort } from "./process_port.ts";
import { repeatingCallModel, type RepeatingCallModel } from "./repeating_call_model.ts";
import { SCRIPTED_MODEL } from "./scripted_model.ts";
import { sessionTextAt, TEAM_LEAD_FILE } from "./steer_gate_modules.ts";
import type { TeamLeadRoute } from "./stop_delivery_modules.ts";
import { context, isIdle, waitUntil } from "./transcript_reader.ts";

export type LoopOptions = Pick<OversightHostOptions, "gate" | "policy">;

export type LoopHost = {
	host: OversightHost;
	/** The fake route of the host. A test may give `route` what a real route has, and plays a stop of the team lead with `stop`. */
	fake: { route: TeamLeadRoute & { running?(childId: string): boolean }; steered: { childId: string; text: string }[]; stop(leafId: string): Promise<void> };
	model: RepeatingCallModel;
	submit(text: string): Promise<unknown>;
	/** Wait until the orchestrator made a request after `before` of them and has no run. Gives how many requests it made in all. */
	settled(before?: number): Promise<number>;
	close(): Promise<void>;
};

export async function openLoopHost(storeFile: string, options: LoopOptions = {}): Promise<LoopHost> {
	const model = repeatingCallModel();
	const models = createModels();
	models.setProvider(model.faux.provider);
	const fake = fakeRoute();
	const host = await startOversightHost({
		storeFile,
		model: SCRIPTED_MODEL,
		models,
		route: fake.route,
		ports: fakeProcessPort({ [TEAM_LEAD_FILE]: sessionTextAt() }, structuredClone(STEERABLE_READ_OUTPUT)).port,
		notifier: (await fakeNotifier(storeFile)).notifier,
		...options,
	});
	return {
		host,
		fake,
		model,
		submit: (text) => admitHostInput(host.harness, host.orchestratorId, text, text),
		async settled(before = 0) {
			await waitUntil(
				async () => model.state.requests > before && (await isIdle(host.harness, host.orchestratorId)),
				(done) => done,
			);
			expect(await isIdle(host.harness, host.orchestratorId)).toBe(true);
			return model.state.requests;
		},
		close: () => host.harness.close(context),
	};
}
