// Each stop of a team lead goes to the orchestrator at once, with its last response. The reading of the stop follows on its own:
// with the stop when it has already ended, and else as a record that starts no turn.
import { setImmediate } from "node:timers/promises";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ConversationId } from "@earendil-works/pi-durable";
import type { ProcessPort } from "../../../core/host_ports.ts";
import type { SessionReader } from "../coding_harness/coding_harness.ts";
import { admitHostInput, noteHostRecord } from "../conversation_host/host_input.ts";
import { redactStrings } from "../secret_sharing/secret_redaction.ts";
import type { OversightEvent } from "../team_lead_oversight/oversight_host.ts";
import type { ReadOutcome } from "../waiting_lead/waiting_state.ts";
import { childReadingRequestId, readStop, type ChildReading } from "./child_reading.ts";
import { readSessionFile } from "./session_read.ts";
import { quoteLateReading, quoteTeamLeadData, quoteUnreadStop, type StopFacts } from "./team_lead_data_quote.ts";
import type { TranscriptRef } from "./team_lead_route.ts";
import { causeOf, deliverUnreadStop, goalOf, type UnreadStopDeps } from "./unread_stop.ts";

export type StopDeliveryDeps = UnreadStopDeps & {
	ports: ProcessPort;
	session: SessionReader;
	/** The rolling digest of a lead: its folder and the folder of the copy that a reader opens, when it has them, and the run at a stop, which settles also when it fails. */
	digests: { folder(childId: string): string | undefined; copyFolder(childId: string): string | undefined; stopped(childId: string): Promise<void> };
	/** Posts the last response of a stop into the lead thread, once for each `key` and after `admitted`. The call takes its place in the thread. */
	post(childId: string, stop: { text: string; key: string; leafId: string }, admitted: Promise<unknown>): Promise<unknown>;
	observe(event: OversightEvent): void;
};

/** One stop between its begin and the end of its reading. `ended` is set as soon as the reading ends. */
type Running = { childId: string; stop: number; leafId: string; reading: Promise<ReadOutcome>; ended?: ReadOutcome };

async function outcomeOf(read: Promise<ChildReading>): Promise<ReadOutcome> {
	try {
		return { child: await read };
	} catch (error) {
		return { cause: causeOf(error) };
	}
}

/** Keep how the reading ended. The reading of an older stop of the lead does not replace the newest one. */
async function keep(d: StopDeliveryDeps, stop: Running, outcome: ReadOutcome): Promise<void> {
	const { childId } = stop;
	const state = await d.waiting.settle(stop, outcome);
	if (state !== undefined) {
		d.memory.reading.set(childId, state);
		if ("child" in outcome) d.memory.newest.set(childId, outcome.child);
	}
	if ("child" in outcome) d.observe({ kind: "stop_read", reading: outcome.child });
}

/** The session id, the leaf, and the last response of a stop, from its session file. */
function factsOf(session: SessionReader, transcriptRef: TranscriptRef, childId: string, leafId: string, file: string): StopFacts {
	const sessionId = session.sessionId(file);
	if (sessionId === undefined) throw new Error(`The session file of team lead ${childId} names no session id`);
	return { childId, sessionId, leafId, transcriptRef, lastResponse: session.lastResponse(file) };
}

const stopRequestId = (facts: StopFacts) => `stop:${facts.sessionId}:${facts.leafId}`;

/**
 * Not awaited: no work of the lead thread may delay or lose a stop. The post takes its place in the thread now, so a steer that answers
 * this stop comes below it.
 */
function postStop(d: StopDeliveryDeps, facts: StopFacts, admitted: Promise<unknown>): void {
	const stop = { text: facts.lastResponse || "(The stop has no response.)", key: stopRequestId(facts), leafId: facts.leafId };
	d.post(facts.childId, stop, admitted).catch((error: unknown) =>
		console.error(`The stop of team lead ${facts.childId} is not in its lead thread: ${d.redact(String(error))}`),
	);
}

/** Admit the one input of a stop. False: the store already holds it. */
async function admitStop(d: StopDeliveryDeps, facts: StopFacts, early: ReadOutcome | undefined): Promise<boolean> {
	const requestId = stopRequestId(facts);
	const known = await d.harness.commit((tx) => tx.submissionByRequest(Number(d.orchestratorId) as ConversationId, requestId), BACKGROUND_CONTEXT);
	const goal = goalOf(d, facts.childId);
	const text =
		early !== undefined && "child" in early
			? quoteTeamLeadData(redactStrings(d.redact, early.child), goal)
			: quoteUnreadStop(redactStrings(d.redact, facts), early === undefined ? "not read yet" : d.redact(`not read: ${early.cause}`), goal);
	await admitHostInput(d.harness, d.orchestratorId, text, requestId);
	return known === undefined;
}

/** Read one stop, deliver it, and give the orchestrator its reading, with the stop or after it. */
function stopDelivery(d: StopDeliveryDeps) {
	const admitted = new Set<string>();
	/** A record with no `text` only takes the request id of a reading that the stop input holds, so no later record repeats it. */
	const recordReading = async (requestId: string, text?: string) => {
		await noteHostRecord(d.harness, d.orchestratorId, requestId, text === undefined ? undefined : { text, at: d.now() });
		if (admitted.has(requestId)) return;
		admitted.add(requestId);
		d.observe({ kind: "reading_admitted", requestId });
	};
	const sendReading = async (facts: StopFacts, outcome: ReadOutcome) => {
		if ("child" in outcome) {
			const child = redactStrings(d.redact, outcome.child);
			return recordReading(childReadingRequestId(outcome.child), quoteLateReading(child, child));
		}
		const requestId = `child.reading.failed:${facts.sessionId}:${facts.leafId}`;
		await noteHostRecord(d.harness, d.orchestratorId, requestId, { text: quoteLateReading(facts, d.redact(`not read: ${outcome.cause}`)), at: d.now() });
	};
	/** A reading that ends after its stop went. A host that closed meanwhile keeps nothing of it: the next host shows the stop as not read. */
	const follow = (running: Running, facts: StopFacts) =>
		void running.reading
			.then(async (outcome) => {
				await keep(d, running, outcome);
				await sendReading(facts, outcome);
			})
			.catch((error: unknown) => console.error(`The reading of a stop of team lead ${running.childId} was lost: ${d.redact(String(error))}`));

	return async (running: Running, facts: StopFacts): Promise<void> => {
		// A reading that needs no further input or output has ended after this turn of the event loop. No stop waits for a slower one.
		await setImmediate();
		const early = running.ended;
		const admission = admitStop(d, facts, early);
		postStop(d, facts, admission);
		const fresh = await admission;
		const lead = d.memory.started.get(running.childId);
		if (lead !== undefined) lead.lastStopAt = d.now();
		d.memory.reading.set(running.childId, { state: "reading" });
		if (early === undefined) return follow(running, facts);
		await keep(d, running, early);
		if (!("child" in early)) return;
		if (fresh) await recordReading(childReadingRequestId(early.child));
		else await sendReading(facts, early);
	};
}

/** Read one stop whose lead has a session file, and deliver it. */
async function readAndDeliver(d: StopDeliveryDeps, deliver: ReturnType<typeof stopDelivery>, ref: TranscriptRef & { sessionFile: string }, { childId, leafId }: { childId: string; leafId: string }): Promise<void> {
	const digested = d.digests.stopped(childId);
	const stop = await d.waiting.begin(childId, leafId);
	// The reading of an earlier stop decides no later steer.
	d.memory.newest.delete(childId);
	const file = readSessionFile(d.ports, ref.sessionFile);
	file.catch(() => {}); // `factsOf` and the read report it, and the read takes it only after the digest run
	// The digest run and the read fold the same new records into one state, so the read starts after the run.
	const read = digested.then(() => readStop(d.ports, ref, childId, d.session, { atStop: file, logDir: d.digests.folder(childId), copyDir: d.digests.copyFolder(childId) }));
	const running: Running = { childId, stop, leafId, reading: outcomeOf(read) };
	void running.reading.then((outcome) => (running.ended = outcome));
	let facts: StopFacts;
	try {
		facts = factsOf(d.session, ref, childId, leafId, await file);
	} catch (error) {
		await deliverUnreadStop(d, { childId, leafId, stop, cause: causeOf(error) });
		throw error;
	}
	await deliver(running, facts);
}

/**
 * The stop handlers of the host. `stop` settles when the stop is with the orchestrator, and waits for no reading that is still running.
 * `unread` takes a stop whose leaf the route could not read.
 */
export function deliverStops(d: StopDeliveryDeps) {
	const deliver = stopDelivery(d);
	const stop = async (stopped: { childId: string; leafId: string }): Promise<void> => {
		const ref = d.memory.refs.get(stopped.childId);
		if (ref?.sessionFile !== undefined) return readAndDeliver(d, deliver, { ...ref, sessionFile: ref.sessionFile }, stopped);
		const cause = `No transcript ref for team lead ${stopped.childId}`;
		await deliverUnreadStop(d, { ...stopped, cause });
		throw new Error(cause);
	};
	return { stop, unread: (unread: { childId: string; cause: string }) => deliverUnreadStop(d, unread) };
}
