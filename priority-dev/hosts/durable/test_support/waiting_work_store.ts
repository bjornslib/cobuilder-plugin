import { admitHostInput } from "../conversation_host/host_input.ts";
import { startHost } from "../conversation_host/orchestrator_host.ts";
import { DELEGATE_PHRASE, SCRIPTED_MODEL, scriptedModel } from "./scripted_model.ts";
import { context, isIdle, textsOf, waitUntil } from "./transcript_reader.ts";
import { seedWaitingDocuments } from "./waiting_work_documents.ts";

/** The conversation ids of the committed fixture `waiting_work_report/fixtures/store.sqlite`. */
export const FIXTURE_ORCHESTRATOR_ID = "1";
export const FIXTURE_TEAM_LEAD_ID = "15";

/**
 * Build the fixture store: the slice 1 host on the scripted model, one orchestrator and one team lead that reported,
 * every conversation idle, and the three seeded documents. The host closes at the end, so the file stands alone.
 */
export async function buildWaitingWorkStore(storeFile: string): Promise<void> {
	const model = scriptedModel();
	const { harness, orchestratorId } = await startHost({ storeFile, model: SCRIPTED_MODEL, models: model.models });
	await admitHostInput(harness, orchestratorId, `Please ${DELEGATE_PHRASE} now`, "fixture-delegate-1");
	await waitUntil(
		() => textsOf(harness, orchestratorId, "assistant"),
		(texts) => texts.includes("Report received."),
	);
	await waitUntil(() => isIdle(harness, orchestratorId), (idle) => idle);
	await seedWaitingDocuments(harness);
	await harness.close(context);
}
