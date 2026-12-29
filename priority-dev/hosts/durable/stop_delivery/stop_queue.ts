import { causeOf } from "./unread_stop.ts";
import type { TeamLeadRoute } from "./team_lead_route.ts";

export type StopHandlers = {
	stop?: Parameters<TeamLeadRoute["onStop"]>[0];
	unread?: Parameters<NonNullable<TeamLeadRoute["onUnreadStop"]>>[0];
};

type QueuedStop = { childId: string; newestLeaf(): Promise<string>; handlers: StopHandlers; report(error: unknown): void };

async function handleStop({ childId, newestLeaf, handlers, report }: QueuedStop): Promise<void> {
	let leafId: string;
	try {
		leafId = await newestLeaf();
	} catch (error) {
		await handlers.unread?.({ childId, cause: causeOf(error) }).catch(report);
		throw error;
	}
	await handlers.stop?.({ childId, leafId });
}

/**
 * The stops of one team lead run one after the other, so the handler sees them in order, each with the newest leaf.
 * A failed stop is reported and does not stop the next one. `report` must not throw.
 */
export const queueStop = (previous: Promise<void>, stop: QueuedStop): Promise<void> => previous.then(() => handleStop(stop)).catch(stop.report);
