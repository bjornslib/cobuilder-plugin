// A stop that the board does not hold: its session was not read, or its post did not go into the lead thread. The store keeps the entry,
// so the lead conversation shows it, also after a restart.
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDoc, type Harness } from "@earendil-works/pi-durable";
import { dropOwed } from "./owed_post.ts";

/** `text` and `cause` hold no vault value. `cause` is set for a session that was not read. */
export type MissingStop = { text: string; time: number; cause?: string };

/** Keyed by childId, then by the leaf of the stop. */
export type MissingStops = Readonly<Record<string, Readonly<Record<string, MissingStop>>>>;

const MissingStopRecords = defineDoc<{ leads: Record<string, Record<string, MissingStop>> }>({
	kind: "priority.missing_stops",
	version: 1,
	scope: "session",
	initial: () => ({ leads: {} }),
	checkpointWhen: () => false,
});

/** Never rejects: no stop waits for this entry, and a host that closed meanwhile keeps none. `owedKey`: the post that this entry stands for. */
export async function keepMissingStop(harness: Harness, childId: string, leafId: string, stop: MissingStop, owedKey?: string): Promise<void> {
	try {
		await harness.commit(async (tx) => {
			const { leads } = await tx.doc(MissingStopRecords);
			leads[childId] ??= {};
			leads[childId]![leafId] = stop;
			if (owedKey !== undefined) await dropOwed(tx, childId, owedKey);
		}, BACKGROUND_CONTEXT);
	} catch (error) {
		console.error(`The lead thread of team lead ${childId} has no entry for a stop: ${error instanceof Error ? error.name : "unknown error"}`);
	}
}

export async function missingStops(harness: Harness): Promise<MissingStops> {
	return (await harness.snapshot(MissingStopRecords, BACKGROUND_CONTEXT))?.leads ?? {};
}
