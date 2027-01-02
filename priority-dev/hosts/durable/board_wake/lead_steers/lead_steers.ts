import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDoc, type Harness, type Transaction } from "@earendil-works/pi-durable";
import type { Policy } from "../../../../core/policy_execution/priority_policy.ts";
import { addBoardSend } from "../board_sends.ts";
import { boardSteerGate, type GateDecision, type OrchestratorState } from "../../steer_gate/steer_gate.ts";
import type { TeamLeadRoute } from "../../stop_delivery/team_lead_route.ts";
import { waitingLeadsIn } from "../../waiting_lead/waiting_state.ts";
import { type BoardSteer, boardSteerOf, isFixedLine, joinedSteer, sendLeadSteer } from "./send_lead_steer.ts";

/** `dropped`: the lead does not run, so the steer waits for the notice to the orchestrator. */
type KeptSteer = BoardSteer & { dropped?: boolean };

/** The steers that are not yet decided, one for each (lead, thread, last message id). It is apart from the outbox of the orchestrator, so the end of an orchestrator wake loses no steer. */
const LeadSteers = defineDoc<{ pending: Record<string, KeptSteer> }>({
	kind: "priority.board_lead_steers",
	version: 1,
	scope: "session",
	initial: () => ({ pending: {} }),
	checkpointWhen: () => false,
});

/** Keep the steer of each named lead, in the commit of the post. */
export async function keepLeadSteers(tx: Transaction, childIds: string[], threadId: string, messageId: string, owners: Record<string, string> = {}): Promise<void> {
	const box = await tx.doc(LeadSteers);
	for (const childId of childIds) box.pending[`${childId} ${threadId} ${messageId}`] = boardSteerOf(childId, threadId, messageId, owners[childId]);
}

export type LeadSteerDeps = {
	route: Pick<TeamLeadRoute, "steer" | "turnRunning">;
	/** The known team leads, read at each decision. */
	state(): OrchestratorState;
	/** The policy of this moment. Undefined: PRIORITY_POLICY. */
	policy(): Policy | undefined;
	/** Opens the attention item of a steer that the gate keeps for the engineer. */
	ask(decision: GateDecision, steer: BoardSteer): Promise<void>;
	/** False when the process of the team lead does not run. */
	running(childId: string): boolean;
	/** The way to the orchestrator for the notices of steers to team leads that do not run. */
	orchestrator: DroppedNotices;
	now(): number;
	/** Return false when the goal reached its budget and no board steer may be sent to `childId`. */
	allowLead?(childId: string): Promise<boolean>;
	/** Return false when the goal reached its budget and no dropped-steer notice may wake the orchestrator. */
	allowRoot?(orchestratorId?: string): Promise<boolean>;
	/** Return the owning orchestrator id of `childId` when known. */
	leadOwner?(childId: string): string | undefined;
};

/** The Reading that may hold a steer of a lead. One that is not there yet holds nothing. */
const holdingReading = (lead: Awaited<ReturnType<typeof waitingLeadsIn>>[string] | undefined) => (lead === undefined || lead.reading ? null : lead.newest);

type Admit = (tx: Transaction, text: string, requestId: string) => Promise<void>;

export type DroppedNotices = {
	/** Waits until the orchestrator has no run, and answers what admits one input to it inside a commit. */
	idle(orchestratorId?: string): Promise<Admit>;
	name(childId: string): string | undefined;
};

/** One paragraph for one lead: it names each of its threads once. */
function noticeOf(name: (childId: string) => string | undefined, steers: KeptSteer[]): string {
	const { childId } = steers[0]!;
	const threads = [...new Set(steers.map((steer) => steer.threadId))];
	const news = threads.length === 1 ? `the new post in board thread ${threads[0]}` : `the new posts in board threads ${threads.join(", ")}`;
	return `Team lead ${name(childId) ?? childId} (${childId}) does not run, so it was not told of ${news}. A steer from you starts it.`;
}

const steerOwner = (d: Pick<LeadSteerDeps, "leadOwner">, steer: KeptSteer) => steer.orchestratorId ?? d.leadOwner?.(steer.childId);

/**
 * Tell the orchestrator of every dropped steer for `ownerId` in one input. The input and the end of its steers are ONE commit, so a restart
 * loses none and tells none twice. A lead that runs again meanwhile gets its steer instead.
 */
async function tell(tx: Transaction, d: LeadSteerDeps, admit: Admit, ownerId: string | undefined): Promise<boolean> {
	const box = await tx.doc(LeadSteers);
	const dropped = Object.entries(box.pending).filter(([, steer]) => steer.dropped && steerOwner(d, steer) === ownerId);
	const gone = dropped.filter(([, steer]) => !d.running(steer.childId));
	if (gone.length > 0) {
		const leads = Map.groupBy(gone.map(([, steer]) => steer), (steer) => steer.childId);
		const text = [...leads.values()].map((steers) => noticeOf(d.orchestrator.name, steers)).join("\n");
		const last = [...leads.values()][0]!.at(-1)!;
		await admit(tx, text, `board-steer-dropped:${last.childId}:${last.threadId}:${last.lastMessageId}`);
		for (const [key] of gone) delete box.pending[key];
	}
	const back = dropped.filter(([, steer]) => d.running(steer.childId));
	for (const [key] of back) delete box.pending[key]!.dropped;
	return back.length > 0 || Object.values(box.pending).some((steer) => steer.dropped);
}

const clearDropped = (harness: Harness, d: Pick<LeadSteerDeps, "leadOwner">, ownerId: string | undefined) =>
	harness.commit(async (tx) => {
		const box = await tx.doc(LeadSteers);
		for (const [key, steer] of Object.entries(box.pending)) {
			if (steer.dropped && steerOwner(d, steer) === ownerId) delete box.pending[key];
		}
	}, BACKGROUND_CONTEXT);

/** The notices wait apart from the steers, so a busy orchestrator holds back no send. One wait is open at most. */
function droppedNotices(d: LeadSteerDeps) {
	let waiting = false;
	const ownerAllowed = async (ownerId: string | undefined) => d.allowRoot === undefined || (await d.allowRoot(ownerId));
	return {
		async due(harness: Harness, posted: () => void): Promise<void> {
			if (waiting) return;
			const box = await harness.snapshot(LeadSteers, BACKGROUND_CONTEXT);
			const first = Object.values(box?.pending ?? {}).find((steer) => steer.dropped);
			if (first === undefined) return;
			const ownerId = steerOwner(d, first);
			if (!(await ownerAllowed(ownerId))) {
				await clearDropped(harness, d, ownerId);
				if (Object.values((await harness.snapshot(LeadSteers, BACKGROUND_CONTEXT))?.pending ?? {}).some((s) => s.dropped)) posted();
				return;
			}
			waiting = true;
			void d.orchestrator
				.idle(ownerId)
				.then(async (admit) => {
					waiting = false;
					if (!(await ownerAllowed(ownerId))) {
						await clearDropped(harness, d, ownerId);
						return;
					}
					if (await harness.commit((tx) => tell(tx, d, admit, ownerId), BACKGROUND_CONTEXT)) posted();
				})
				.catch((error: unknown) => {
					waiting = false;
					console.error("The orchestrator was not told of the team leads that do not run:", error);
				});
		},
	};
}

type Taken = { send?: { keys: string[]; steer: BoardSteer }; ask?: { key: string; steer: BoardSteer; decision: GateDecision } };

/**
 * Take the pending steers of `childId` (which has no run), and answer what to do with them.
 * When `leadAllowed` is false, pending steers for `childId` are dropped without marking `dropped` or waking the orchestrator.
 */
async function take(tx: Transaction, d: LeadSteerDeps, childId: string, leadAllowed: boolean): Promise<Taken | undefined> {
	const box = await tx.doc(LeadSteers);
	const waiting = await waitingLeadsIn(tx);
	const pending = Object.entries(box.pending).filter(([, steer]) => !steer.dropped);
	if (pending.length === 0) return undefined;
	if (!leadAllowed) {
		for (const [key, stored] of pending) if (stored.childId === childId) delete box.pending[key];
		return {};
	}
	const allowed: BoardSteer[] = [];
	const keys: string[] = [];
	const denied: string[] = [];
	for (const [key, stored] of pending) {
		if (stored.childId !== childId) continue;
		const owner = stored.orchestratorId ?? d.leadOwner?.(childId);
		const steer = owner === undefined ? { ...stored } : { ...stored, orchestratorId: owner };
		const decision = isFixedLine(steer) ? boardSteerGate(steer, d.state(), holdingReading(waiting[childId]), d.policy()) : undefined;
		if (decision?.verdict === "ASK") return { ask: { key, steer, decision } };
		if (decision?.verdict !== "ALLOW") denied.push(key);
		else if (!d.running(childId)) stored.dropped = true;
		else {
			allowed.push(steer);
			keys.push(key);
		}
	}
	for (const key of denied) delete box.pending[key];
	const [first, ...rest] = allowed;
	return first === undefined ? {} : { send: { keys, steer: joinedSteer([first, ...rest]) } };
}

/** Sends the pending steers, one lead at a time. `posted` follows a commit that kept a steer, or the end of a run of a lead; `start` sends what an earlier host left. */
export function leadSteers(d: LeadSteerDeps & { setTimer(run: () => unknown, ms: number): unknown }) {
	let harness: Harness | undefined;
	let queue = Promise.resolve();
	const notices = droppedNotices(d);

	/** `sent` is the steer that the lead now has. Its record goes in the commit that ends it. */
	const forget = (keys: string[], sent?: BoardSteer) =>
		harness!.commit(async (tx) => {
			const box = await tx.doc(LeadSteers);
			for (const key of keys) delete box.pending[key];
			if (sent !== undefined) await addBoardSend(tx, { at: d.now(), kind: "board-steer", by: "host", childId: sent.childId, text: sent.text });
		}, BACKGROUND_CONTEXT);
	const markDropped = (keys: string[]) =>
		harness!.commit(async (tx) => {
			const box = await tx.doc(LeadSteers);
			for (const key of keys) box.pending[key]!.dropped = true;
		}, BACKGROUND_CONTEXT);
	// A send that a running lead refuses or fails is not tried again: the post stays on the board. A lead that ended meanwhile counts as not running.
	const send = async ({ keys, steer }: NonNullable<Taken["send"]>) => {
		let answer: "queued" | "refused" | undefined;
		try {
			answer = await sendLeadSteer(steer, d.route);
		} catch (error) {
			console.error(`The board steer of team lead ${steer.childId} was not sent:`, error);
		}
		const canDrop = answer !== "queued" && !d.running(steer.childId) && (d.allowLead === undefined || (await d.allowLead(steer.childId)));
		await (canDrop ? markDropped(keys) : forget(keys, answer === "queued" ? steer : undefined));
	};
	const nextChild = async () => {
		const box = await harness!.snapshot(LeadSteers, BACKGROUND_CONTEXT);
		const pending = Object.entries(box?.pending ?? {}).filter(([, steer]) => !steer.dropped);
		return pending.find(([, steer]) => d.route.turnRunning?.(steer.childId) !== true)?.[1].childId;
	};
	const drain = async () => {
		for (;;) {
			const childId = await nextChild();
			if (childId === undefined) return;
			const leadAllowed = d.allowLead === undefined || (await d.allowLead(childId));
			const taken = await harness!.commit((tx) => take(tx, d, childId, leadAllowed), BACKGROUND_CONTEXT);
			if (taken === undefined) return;
			if (taken.ask !== undefined) {
				const { key, steer, decision } = taken.ask;
				if (d.allowLead === undefined || (await d.allowLead(steer.childId))) {
					// The item is open before its send, so a failed send loses nothing.
					await d.ask(decision, steer).catch((error: unknown) => console.error(`The engineer was not told of the held steer of team lead ${steer.childId}:`, error));
				}
				await forget([key]);
			}
			if (taken.send !== undefined) {
				if (d.allowLead !== undefined && !(await d.allowLead(taken.send.steer.childId))) await forget(taken.send.keys);
				else await send(taken.send);
			}
		}
	};
	let scheduled = false;
	const posted = () => {
		if (scheduled) return;
		scheduled = true;
		d.setTimer(() => {
			scheduled = false;
			queue = queue
				.then(drain)
				.then(() => notices.due(harness!, posted))
				.catch((error: unknown) => console.error("The board steers were not sent:", error));
		}, 0);
	};

	return {
		posted,
		async start(opened: Harness): Promise<void> {
			harness = opened;
			const box = await opened.snapshot(LeadSteers, BACKGROUND_CONTEXT);
			if (Object.keys(box?.pending ?? {}).length > 0) posted();
		},
	};
}
