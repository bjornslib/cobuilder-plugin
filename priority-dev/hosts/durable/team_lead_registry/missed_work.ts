// What the host missed while it was down (epic E3, "Missed work" and "Lost steer"). At host open, each stored team lead's session file is
// read once. A stop that never reached the orchestrator is delivered, a run that was cut off gives one message, and a sent steer that the
// session does not hold is reported. Each input has a request id, so a later host adds nothing.
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ConversationId, Harness } from "@earendil-works/pi-durable";
import type { ProcessPort } from "../../../core/host_ports.ts";
import type { SessionReader } from "../coding_harness/coding_harness.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { missingStops } from "../lead_threads/missing_stop.ts";
import { type AuthorizationRecord, markLost } from "../steer_delivery/authorization_record.ts";
import { steerMarkOf } from "../steer_delivery/steer_sent_once.ts";
import { readSessionFile } from "../stop_delivery/session_read.ts";
import type { TeamLeadRecord } from "../stop_delivery/team_lead_route.ts";
import { causeOf, unreadRequestId } from "../stop_delivery/unread_stop.ts";
import type { SavedStop } from "../waiting_lead/waiting_state.ts";

export type CatchUpDeps = {
	harness: Harness;
	orchestratorId: string;
	ports: ProcessPort;
	session: SessionReader;
	/** The team leads that this host took over from an earlier one. */
	leads: readonly TeamLeadRecord[];
	/** The newest stop that an earlier host saved of each lead. */
	savedStops: Readonly<Record<string, SavedStop>>;
	/** Every authorization record of the store. */
	records(): AuthorizationRecord[];
	/** The stop path of the host: it reads the stop and gives it to the orchestrator. */
	stop(stopped: { childId: string; leafId: string }): Promise<void>;
	/** Return the owning orchestrator id of `childId` when known. */
	leadOwner?(childId: string): string | undefined;
	now(): number;
	redact(text: string): string;
};

const ownerOfLead = (d: Pick<CatchUpDeps, "orchestratorId" | "leadOwner">, childId: string) => d.leadOwner?.(childId) ?? d.orchestratorId;

/** The sent steers that no user message of the session holds. A record with no steer id is older than this check. */
export function lostSteers(session: SessionReader, text: string, records: readonly AuthorizationRecord[]): AuthorizationRecord[] {
	return records.filter(({ steerId, lostAt }) => steerId !== undefined && lostAt === undefined && !session.holdsSteer(text, steerMarkOf(steerId)));
}

/** Report each steer to `childId` that was sent after its saved stop and is lost. The mark comes after the input, so a kill loses neither. */
async function reportLostSteers(d: CatchUpDeps, childId: string, text: string): Promise<void> {
	const after = d.savedStops[childId]?.at ?? 0;
	const sent = d.records().filter((record) => record.childId === childId && record.sentAt !== null && record.sentAt > after);
	const targetId = ownerOfLead(d, childId);
	for (const record of lostSteers(d.session, text, sent)) {
		const report = `A steer to team lead ${childId} is lost: its session holds no message with it, so the team lead may not have got it. The host sent nothing again. If it is still needed, send it again. The steer was:\n${d.redact(record.text ?? "(its text was not kept)")}`;
		await admitHostInput(d.harness, targetId, report, `restore-steer:${record.actionHash}`);
		await markLost(d.harness, record, d.now());
	}
}

/** Deliver the stop at `leafId`, unless the orchestrator already has its input, as a read stop or as an unread one. */
async function deliverMissedStop(d: CatchUpDeps, childId: string, sessionId: string, leafId: string): Promise<void> {
	const orchestrator = Number(ownerOfLead(d, childId)) as ConversationId;
	const known = await d.harness.commit(async (tx) => (await tx.submissionByRequest(orchestrator, `stop:${sessionId}:${leafId}`)) ?? (await tx.submissionByRequest(orchestrator, unreadRequestId(childId, leafId))), BACKGROUND_CONTEXT);
	if (known === undefined) await d.stop({ childId, leafId });
}

/**
 * True when a stop whose leaf could not be read came after the newest message of the session: the orchestrator already has that stop.
 * A message that is newer than each such stop is new work.
 */
async function newestStopWasUnread(d: CatchUpDeps, childId: string, text: string): Promise<boolean> {
	const written = d.session.entries(text, 0).entries.at(-1)?.time ?? 0;
	const missing = Object.entries((await missingStops(d.harness))[childId] ?? {});
	return missing.some(([leafId, { time }]) => leafId.startsWith("unread:") && time >= written);
}

/** The session file and the session id in it. Undefined: there is nothing to look at, or the orchestrator now knows why it cannot be. */
async function readLead(d: CatchUpDeps, { childId, sessionFile }: TeamLeadRecord): Promise<{ text: string; sessionId: string } | undefined> {
	const savedLeaf = d.savedStops[childId]?.leafId;
	try {
		const text = await readSessionFile(d.ports, sessionFile);
		const sessionId = d.session.sessionId(text);
		if (sessionId === undefined) throw new Error("The session file names no session id");
		return { text, sessionId };
	} catch (error) {
		const cause = causeOf(error);
		// A lead that never started has no file yet, and no saved stop.
		if (savedLeaf === undefined && cause.includes("No such file or directory")) return undefined;
		const report = `The session file of team lead ${childId} could not be read after the host started, so the host cannot tell what it missed: ${d.redact(cause)}`;
		await admitHostInput(d.harness, ownerOfLead(d, childId), report, `restore-unread:${childId}:${savedLeaf ?? ""}`);
		return undefined;
	}
}

async function catchUpLead(d: CatchUpDeps, lead: TeamLeadRecord): Promise<void> {
	const { childId } = lead;
	const read = await readLead(d, lead);
	if (read === undefined) return;
	const { text, sessionId } = read;
	const savedLeaf = d.savedStops[childId]?.leafId;
	// Before any stop: a delivered stop moves the saved time past the steers.
	await reportLostSteers(d, childId, text);
	const { state, messageId } = d.session.resumeStateOf(text, savedLeaf);
	// The host can die between the save of a leaf and the input of its stop.
	if (savedLeaf !== undefined) await deliverMissedStop(d, childId, sessionId, savedLeaf);
	if (state === "settled" && !(await newestStopWasUnread(d, childId, text))) await deliverMissedStop(d, childId, sessionId, d.session.newestLeafId(text)!);
	if (state === "cut off" && lead.noRestart === undefined) {
		const report = `Team lead ${childId} was cut off in a run: the host stopped before the run ended. It does not go on by itself. Steer it if its work is still needed.`;
		await admitHostInput(d.harness, ownerOfLead(d, childId), report, `restore:${childId}:${messageId}`);
	}
}

/** Look at each lead that the host took over. A failure of one lead is logged, and the others still get their turn. */
export async function catchUpTeamLeads(d: CatchUpDeps): Promise<void> {
	for (const lead of d.leads) {
		try {
			await catchUpLead(d, lead);
		} catch (error) {
			console.error(`The missed work of team lead ${lead.childId} was not looked up: ${d.redact(causeOf(error))}`);
		}
	}
}
