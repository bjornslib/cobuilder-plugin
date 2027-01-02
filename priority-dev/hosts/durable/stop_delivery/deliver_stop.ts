// Each stop of a team lead goes to the orchestrator at once, with its last response. The reading of the stop follows on its own:
// with the stop when it has already ended, and else as a record that starts no turn.
import { setImmediate } from "node:timers/promises";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ConversationId } from "@earendil-works/pi-durable";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { checkStop, type StopCheckDeps } from "../done_check/stop_check.ts";
import type { ProviderFailure, SessionReader } from "../coding_harness/coding_harness.ts";
import { admitHostInput, noteHostRecord } from "../conversation_host/host_input.ts";
import type { ProviderRecovery, RecoveryPlan } from "../provider_recovery/provider_recovery.ts";
import { redactStrings } from "../secret_sharing/secret_redaction.ts";
import type { OversightEvent } from "../team_lead_oversight/oversight_host.ts";
import type { ReadOutcome } from "../waiting_lead/waiting_state.ts";
import { childReadingRequestId, readStop, type ChildReading } from "./child_reading.ts";
import { readSessionFile } from "./session_read.ts";
import { quoteLateReading, quoteTeamLeadData, quoteUnreadStop, type StopFacts } from "./team_lead_data_quote.ts";
import type { TranscriptRef } from "./team_lead_route.ts";
import { causeOf, deliverUnreadStop, jobOf, leadOrchestratorId, type UnreadStopDeps } from "./unread_stop.ts";

export type StopDeliveryDeps = UnreadStopDeps & {
	/** Runs the done check of a job at a stop that reads done. */
	route: StopCheckDeps["route"];
	ports: ProcessPort;
	session: SessionReader;
	/** The rolling digest of a lead: its folder and the folder of the copy that a reader opens, when it has them, and the run at a stop, which settles also when it fails. */
	digests: { folder(childId: string): string | undefined; copyFolder(childId: string): string | undefined; stopped(childId: string): Promise<void> };
	/**
	 * Keeps the post of a stop as owed, runs `admit`, and posts its last response into the lead thread after it, once for each `key`. The
	 * call takes its place in the thread. Answers what `admit` answers.
	 */
	post<T>(childId: string, stop: { text: string; key: string; leafId: string; time: number }, admit: () => Promise<T>): Promise<T>;
	recovery: Pick<ProviderRecovery, "failed" | "answered">;
	observe(event: OversightEvent): void;
	/** Return false when the goal reached its budget and no stop should be delivered. */
	allow?(childId: string): Promise<boolean>;
	/** Optional hooks called on every team-lead stop to save WIP and push clean commits. */
	saveWip?(childId: string): Promise<unknown>;
	pushWork?(childId: string): Promise<unknown>;
};

/** One stop between its begin and the end of its reading. `ended` is set as soon as the reading ends. */
type Running = { childId: string; stop: number; leafId: string; reading: Promise<ReadOutcome>; ended?: ReadOutcome };

async function outcomeOf(read: Promise<ChildReading>): Promise<ReadOutcome> {
	try { return { child: await read }; } catch (error) { return { cause: causeOf(error) }; }
}

const failureText = ({ kind, message }: ProviderFailure) => `The model provider ended this turn: ${kind}. ${message}`;

/** The reading of a stop. A turn that the model provider ended holds no answer to read, so no model reads it. */
async function readingOf(session: SessionReader, file: Promise<string>, read: () => Promise<ChildReading>): Promise<ReadOutcome> {
	const failure = await file.then(session.providerFailure, () => undefined); // `read` reports a file that cannot be read
	return failure === undefined ? outcomeOf(read()) : { cause: failureText(failure), provider: failure.kind };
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
	const providerFailure = session.providerFailure(file);
	const stop = { childId, sessionId, leafId, transcriptRef };
	return providerFailure === undefined ? { ...stop, lastResponse: session.lastResponse(file) } : { ...stop, lastResponse: failureText(providerFailure), providerFailure };
}

/** What the host does about the failure of a stop, or undefined for a stop with an answer. A fault here loses no stop. */
async function recoveryOf(d: StopDeliveryDeps, { childId, leafId, providerFailure }: StopFacts): Promise<RecoveryPlan | undefined> {
	try {
		if (providerFailure !== undefined) return await d.recovery.failed(childId, leafId, { ...providerFailure, message: d.redact(providerFailure.message) });
		await d.recovery.answered(childId);
	} catch (error) {
		console.error(`The recovery of team lead ${childId} failed: ${d.redact(causeOf(error))}`);
	}
	return undefined;
}

const stopRequestId = (facts: StopFacts) => `stop:${facts.sessionId}:${facts.leafId}`;

/** Admit the one input of a stop. False: the store already holds it. `quiet`: the host handles the stop itself, so it starts no turn of the orchestrator. */
async function admitStop(d: StopDeliveryDeps, facts: StopFacts, early: ReadOutcome | undefined, quiet: boolean): Promise<boolean> {
	const requestId = stopRequestId(facts);
	const targetId = leadOrchestratorId(d, facts.childId);
	const known = await d.harness.commit((tx) => tx.submissionByRequest(Number(targetId) as ConversationId, requestId), BACKGROUND_CONTEXT);
	const job = jobOf(d, facts.childId, facts.leafId);
	const text =
		early !== undefined && "child" in early
			? quoteTeamLeadData(redactStrings(d.redact, early.child), job)
			: quoteUnreadStop(redactStrings(d.redact, facts), early === undefined ? "not read yet" : d.redact(`not read: ${early.cause}`), job);
	if (quiet) await noteHostRecord(d.harness, targetId, requestId, { text, at: d.now() });
	else await admitHostInput(d.harness, targetId, text, requestId);
	return known === undefined;
}

/** Read one stop, deliver it, and give the orchestrator its reading, with the stop or after it. */
function stopDelivery(d: StopDeliveryDeps) {
	const admitted = new Set<string>();
	/** A record with no `text` only takes the request id of a reading that the stop input holds, so no later record repeats it. */
	const recordReading = async (childId: string, requestId: string, text?: string) => {
		await noteHostRecord(d.harness, leadOrchestratorId(d, childId), requestId, text === undefined ? undefined : { text, at: d.now() });
		if (admitted.has(requestId)) return;
		admitted.add(requestId);
		d.observe({ kind: "reading_admitted", requestId });
	};
	const sendReading = async (facts: StopFacts, outcome: ReadOutcome) => {
		if ("child" in outcome) {
			const child = redactStrings(d.redact, outcome.child);
			return recordReading(facts.childId, childReadingRequestId(outcome.child), quoteLateReading(child, child));
		}
		const requestId = `child.reading.failed:${facts.sessionId}:${facts.leafId}`;
		await noteHostRecord(d.harness, leadOrchestratorId(d, facts.childId), requestId, { text: quoteLateReading(facts, d.redact(`not read: ${outcome.cause}`)), at: d.now() });
	};
	/** A reading that ends after its stop went. A host that closed meanwhile keeps nothing of it: the next host shows the stop as not read. */
	const follow = (running: Running, facts: StopFacts) =>
		void running.reading
			.then(async (outcome) => {
				await keep(d, running, outcome);
				await sendReading(facts, outcome);
			})
			.catch((error: unknown) => console.error(`The reading of a stop of team lead ${running.childId} was lost: ${d.redact(String(error))}`));

	return async (running: Running, found: StopFacts): Promise<void> => {
		// A reading that needs no further input or output has ended after this turn of the event loop. Only a job with a check waits for a slower
		// one: its stop goes with the result of the check, which runs only when the stop reads done.
		await setImmediate();
		const early = d.memory.checks.has(running.childId) ? await running.reading : running.ended;
		if (early !== undefined && "child" in early && early.child.reading.result?.status === "done") await checkStop(d, running.childId, running.leafId);
		const recovery = await recoveryOf(d, found);
		const facts = recovery === undefined ? found : { ...found, lastResponse: `${found.lastResponse} ${recovery.text}` };
		// No post is awaited: no work of the lead thread may delay or lose a stop. It takes its place in the thread now, so a steer that
		// answers this stop comes below it.
		const post = { text: facts.lastResponse || "(The stop has no response.)", key: stopRequestId(facts), leafId: facts.leafId, time: d.now() };
		const fresh = await d.post(facts.childId, post, () => admitStop(d, facts, early, recovery?.asks === false));
		const lead = d.memory.started.get(running.childId);
		if (lead !== undefined) lead.lastStopAt = d.now();
		d.memory.reading.set(running.childId, { state: "reading" });
		if (early === undefined) return follow(running, facts);
		await keep(d, running, early);
		if (!("child" in early)) return;
		if (fresh) await recordReading(facts.childId, childReadingRequestId(early.child));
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
	const read = () => digested.then(() => readStop(d.ports, ref, childId, d.session, { atStop: file, logDir: d.digests.folder(childId), copyDir: d.digests.copyFolder(childId) }));
	const running: Running = { childId, stop, leafId, reading: readingOf(d.session, file, read) };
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

async function allowAndSave(d: StopDeliveryDeps, childId: string): Promise<boolean> {
	if (d.allow !== undefined && !(await d.allow(childId))) return false;
	for (const [label, hook] of [["WIP save", d.saveWip], ["Git push", d.pushWork]] as const) {
		try { await hook?.(childId); } catch (error) { console.error(`${label} for team lead ${childId} failed: ${d.redact(causeOf(error))}`); }
	}
	return true;
}

/** The stop handlers of the host: `stop` settles when the stop reaches the orchestrator; `unread` handles unreadable leaves. */
export function deliverStops(d: StopDeliveryDeps) {
	const deliver = stopDelivery(d);
	const stop = async (stopped: { childId: string; leafId: string }): Promise<void> => {
		if (!(await allowAndSave(d, stopped.childId))) return;
		const ref = d.memory.refs.get(stopped.childId);
		if (ref?.sessionFile !== undefined) return readAndDeliver(d, deliver, { ...ref, sessionFile: ref.sessionFile }, stopped);
		const cause = `No transcript ref for team lead ${stopped.childId}`;
		await deliverUnreadStop(d, { ...stopped, cause });
		throw new Error(cause);
	};
	const unread = async (entry: { childId: string; cause: string }) => ((await allowAndSave(d, entry.childId)) ? deliverUnreadStop(d, entry) : undefined);
	return { stop, unread };
}
