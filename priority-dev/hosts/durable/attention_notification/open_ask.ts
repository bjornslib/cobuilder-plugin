// A question item: the orchestrator asks the engineer, with an answer or a steer that starts with `Escalate:`.
import { createHash } from "node:crypto";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDoc, type Harness, type Storage } from "@earendil-works/pi-durable";
import type { OrchestratorState } from "../steer_gate/steer_gate.ts";
import { type AttentionItem, isAsk, openAskItem, openAttentionItems } from "./attention_item.ts";
import { attentionLevel } from "./attention_level.ts";
import type { Notifier } from "./attention_notifier.ts";

/** True for a text that asks the engineer. */
export const isEscalation = (text: string): boolean => /^\s*Escalate:/.test(text);

export const ASK_REASON = "The orchestrator asks you.";

/** The item number of each source that asked, so one source opens one item, also after its item closed. */
const Asked = defineDoc<{ numbers: Record<string, number> }>({
	kind: "priority.asked_sources",
	version: 1,
	scope: "session",
	initial: () => ({ numbers: {} }),
	checkpointWhen: () => false,
});

/** `source` names what asked. `inReply`: the text is an answer of the orchestrator. `from`: the Telegram input of its turn. */
export type Ask = { kind: "question" | "process-exit"; label?: "Silent stop"; childId?: string; orchestratorId?: string; source: string; text: string; reason: string; from?: string; inReply?: true };

/** `now` stamps the item. */
export type AskDeps = { harness: Harness; state(): OrchestratorState; now(): number; notifier: Notifier };

/** Open the item of one question and send it. Null when the source has its item already: nothing is then written. */
export async function openAsk(ask: Ask, deps: AskDeps): Promise<AttentionItem | null> {
	const { source, childId, ...fields } = ask;
	const item = await deps.harness.commit(async (tx) => {
		const asked = await tx.doc(Asked);
		if (asked.numbers[source] !== undefined) return null;
		const opened = await openAskItem(tx, {
			...fields,
			...(childId === undefined ? {} : { childId }),
			actionHash: createHash("sha256").update(`${ask.kind} ${source}`).digest("hex"),
			level: attentionLevel(childId === undefined ? undefined : deps.state().newestReadings[childId]),
			time: deps.now(),
		});
		asked.numbers[source] = opened.number!;
		return opened;
	}, BACKGROUND_CONTEXT);
	if (item !== null) await deps.notifier.send(item);
	return item;
}

/** The source of the question that an orchestrator answer asks. */
export const entrySource = (entryId: string | number) => `entry:${entryId}`;

/** The item number of each question that the orchestrator answers from entry `from` to entry `to` asked. */
export async function askedIn(harness: Harness, from: number, to: number): Promise<number[]> {
	const asked = await harness.snapshot(Asked, BACKGROUND_CONTEXT);
	return Object.entries(asked?.numbers ?? {}).flatMap(([source, number]) => {
		const id = source.startsWith("entry:") ? Number(source.slice(6)) : Number.NaN;
		return id >= from && id <= to ? [number] : [];
	});
}

/** The open item of `number` that asks the engineer: these are the ones that an answer closes. */
export async function openQuestion(harness: Harness, storage: Storage, number: number): Promise<Readonly<AttentionItem> | undefined> {
	return (await openAttentionItems(harness, storage)).find((item) => isAsk(item) && item.number === number);
}
