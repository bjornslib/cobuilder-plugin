// A start that lacks a grant waits for a press of the engineer on an attention item of kind `grant`.

import { createHash } from "node:crypto";
import { BACKGROUND_CONTEXT, type Context } from "@earendil-works/chord/context";
import { type ConversationId, defineDocFamily, type Harness, LiveDoc } from "@earendil-works/pi-durable";
import { type AttentionItem, findAttention, openGrantItem, setAttentionReason } from "../attention_notification/attention_item.ts";
import { type Closing, closeItemIn } from "../attention_notification/closed_item.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import type { PressDecision, PressOutcome } from "../engineer_channels/engineer_press.ts";
import { ownerOf } from "../orchestrator_registry/orchestrator_records.ts";
import { type RepoRef, repoKey } from "../repo_workspace/repo_goal.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import type { AccessMode, WorkspaceMode } from "./launch_spec.ts";
import { recordGoalRepoGrant } from "./goal_repo_grant.ts";
import { findStart, recordStart } from "./start_team_lead_tool.ts";

export const HELD_START_KIND = "priority.held_start";

/** One start that waits, or waited, for a press. `secrets` are all the names that Allow gives, and `callKey` is the key of the call that asked for it. */
export type HeldStart = {
	actionHash: string;
	task: string;
	name: string;
	secrets: string[];
	repo: RepoRef | null;
	/** The line to the team lead on its repo. */
	note?: string;
	/** The goal of the engineer that the call answered, its id, and the command of its `Check:` line. */
	goal?: string;
	goalId?: string;
	check?: string;
	role?: string;
	models?: string[];
	workspace?: WorkspaceMode;
	sharedWith?: string;
	access?: AccessMode;
	baseCommit?: string;
	callKey: string;
	orchestratorId?: string;
	/** The number of the attention item. */
	number: number;
	state: "held" | "starting" | "started" | "denied";
	childId?: string;
};

/** What a new item needs besides the start: which names he typed before, the Telegram input of the turn, and the clock. */
export type HoldInput = { start: Omit<HeldStart, "state" | "number" | "actionHash" | "childId">; named: Set<string>; from: string | undefined; now(): number };

/** What the press needs of the host. */
export type GrantHost = Pick<OversightHost, "harness" | "storage" | "orchestratorId" | "redact" | "startAllowed" | "steering">;

const HeldStarts = defineDocFamily<HeldStart, HeldStart>({
	kind: HELD_START_KIND,
	version: 1,
	family: true,
	scope: "session",
	initial: (seed) => seed,
	checkpointWhen: () => false,
});

/** The held start of an action hash, or undefined. */
export const findHeldStart = (harness: Harness, actionHash: string) => harness.snapshot(HeldStarts, actionHash, BACKGROUND_CONTEXT);

function hashOf({ task, name, secrets, repo, orchestratorId }: HoldInput["start"]): string {
	const parts: unknown[] = ["grant", task, name, [...secrets].sort(), repo === null ? "" : repoKey(repo)];
	if (orchestratorId !== undefined) parts.push(orchestratorId);
	return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

/** The request id of the Telegram message that started the running turn, or undefined. */
export async function telegramInputOf(harness: Harness, conversationId: ConversationId, context: Context): Promise<string | undefined> {
	const inputs = (await harness.snapshot(LiveDoc, conversationId, context))?.run?.inputs ?? [];
	for (const id of inputs) {
		const record = await (await harness.submission(id, context))?.status(context);
		if (record?.requestId?.startsWith("telegram:")) return record.requestId;
	}
	return undefined;
}

/**
 * Hold one start, keyed by a hash of its task, name, secret names, and repo. A new one opens its attention item in the same commit, and `opened`
 * is that item. A repeat opens nothing and gives the stored start, whatever its state.
 */
export async function holdStart(harness: Harness, { start, named, from, now }: HoldInput): Promise<{ held: HeldStart; opened: AttentionItem | null }> {
	const actionHash = hashOf(start);
	const known = await findHeldStart(harness, actionHash);
	if (known !== undefined) return { held: known, opened: null };
	const repo = start.repo === null ? null : `${start.repo.owner}/${start.repo.name}`;
	const grant = { task: start.task, secrets: start.secrets.map((name) => ({ name, namedBefore: named.has(name) })), repo };
	const opened = await harness.commit(async (tx) => {
		const doc = await tx.doc(HeldStarts, actionHash, { ...start, actionHash, number: 0, state: "held" });
		if (doc.number !== 0) return null;
		const item = await openGrantItem(tx, { actionHash, text: start.task, grant, time: now(), ...(from === undefined ? {} : { from }), ...(start.orchestratorId === undefined ? {} : { orchestratorId: start.orchestratorId }) });
		doc.number = item.number!;
		return item;
	}, BACKGROUND_CONTEXT);
	return { held: (await findHeldStart(harness, actionHash))!, opened };
}

/** One input to the orchestrator about a held start. Its request id keeps it to once. */
async function tell(host: GrantHost, held: HeldStart, what: string, text: string): Promise<void> {
	const owner = ownerOf(held, host.orchestratorId);
	const targetId = owner !== host.orchestratorId && (await host.harness.conversation(Number(owner) as ConversationId, BACKGROUND_CONTEXT)) === undefined ? host.orchestratorId : owner;
	return admitHostInput(host.harness, targetId, text, `press:grant:${held.actionHash}#${held.number}:${what}`);
}

/** Take the held start for one press: "starting" for Allow, "denied" and no item for Deny. Undefined: this press took it. */
async function claim(host: GrantHost, seen: HeldStart, decision: PressDecision): Promise<PressOutcome | undefined> {
	const item = await findAttention(host.harness, seen.actionHash);
	const closing: Closing = { reason: "denied", by: "engineer", closedAt: host.steering.now(), answer: "No team lead started." };
	return host.harness.commit(async (tx) => {
		const doc = await tx.doc(HeldStarts, seen.actionHash, seen);
		if (doc.state !== "held") return doc.state === "starting" ? "duplicate" : "unknown";
		doc.state = decision === "allow" ? "starting" : "denied";
		if (decision === "deny") await closeItemIn(tx, seen.actionHash, item, closing);
		return undefined;
	}, BACKGROUND_CONTEXT);
}

/** Close the item of a start whose team lead runs, and keep the start document of its call. */
async function close(host: GrantHost, seen: HeldStart, childId: string): Promise<void> {
	const item = await findAttention(host.harness, seen.actionHash);
	const closing: Closing = { reason: "allowed", by: "engineer", closedAt: host.steering.now(), answer: `Team lead ${childId} runs the task.` };
	await host.harness.commit(async (tx) => {
		const doc = await tx.doc(HeldStarts, seen.actionHash, seen);
		doc.state = "started";
		doc.childId = childId;
		const owner = ownerOf(seen, host.orchestratorId);
		await recordStart(tx, seen.callKey, { childId, task: seen.task, startedAt: Date.now(), ...(seen.orchestratorId === undefined ? {} : { orchestratorId: seen.orchestratorId }) });
		if (seen.repo !== null && seen.goalId !== undefined) await recordGoalRepoGrant(tx, seen.goalId, repoKey(seen.repo), owner);
		await closeItemIn(tx, seen.actionHash, item, closing);
	}, BACKGROUND_CONTEXT);
}

/** A start that failed waits again, and its item says why. */
async function holdAgain(host: GrantHost, seen: HeldStart, error: unknown): Promise<void> {
	const reason = host.redact(`The start failed: ${error instanceof Error ? error.message : String(error)}`);
	console.error(`The press on attention item #${seen.number} failed:`, reason);
	const item = await findAttention(host.harness, seen.actionHash);
	await host.harness.commit(async (tx) => {
		(await tx.doc(HeldStarts, seen.actionHash, seen)).state = "held";
		if (item !== undefined) await setAttentionReason(tx, item, reason);
	}, BACKGROUND_CONTEXT);
}

async function allow(host: GrantHost, seen: HeldStart): Promise<PressOutcome> {
	// A later message of the engineer can have granted the same call, so its team lead runs already.
	const running = await findStart(host.harness, seen.callKey);
	let childId = running?.childId;
	if (childId === undefined) {
		try {
			({ childId } = await host.startAllowed(seen.task, seen.secrets, {
				name: seen.name || undefined, note: seen.note, goal: seen.goal, goalId: seen.goalId, check: seen.check,
				role: seen.role, models: seen.models, workspace: seen.workspace, sharedWith: seen.sharedWith, access: seen.access, baseCommit: seen.baseCommit,
				...(seen.orchestratorId === undefined ? {} : { orchestratorId: seen.orchestratorId }),
			}));
		} catch (error) {
			await holdAgain(host, seen, error);
			return "error";
		}
	}
	await close(host, seen, childId);
	await tell(host, seen, "allow", `The engineer allowed attention item #${seen.number}. Team lead ${childId} runs its task. Do not start it again.`);
	return running === undefined ? "sent" : "duplicate";
}

/** The press of the engineer on a grant item. Allow starts that team lead once with the names of the item. Deny starts nothing. */
export async function pressHeldStart(host: GrantHost, actionHash: string, decision: PressDecision): Promise<PressOutcome> {
	const seen = await findHeldStart(host.harness, actionHash);
	if (seen === undefined) return "unknown";
	const refused = await claim(host, seen, decision);
	if (refused !== undefined) return refused;
	if (decision === "allow") return allow(host, { ...seen, state: "starting" });
	await tell(host, seen, "deny", `The engineer denied attention item #${seen.number}. No team lead started for it. Do not try it again.`);
	return "denied";
}

/**
 * After a restart, a start that was still starting may or may not have a team lead. Close its item, tell the orchestrator once, and start nothing.
 * The telling comes first, so a second stop of the host cannot lose it.
 */
export async function settleHeldStarts(host: Pick<GrantHost, "harness" | "storage" | "orchestratorId">, now: () => number): Promise<void> {
	let cursor: Parameters<GrantHost["storage"]["scanDocuments"]>[2];
	do {
		const page = await host.storage.scanDocuments({ scope: { kind: "session" }, at: "current", kind: HELD_START_KIND }, 100, cursor, BACKGROUND_CONTEXT);
		for (const { key } of page.items) {
			const held = await findHeldStart(host.harness, key!);
			if (held?.state !== "starting") continue;
			await tell(host as GrantHost, held, "cut", `A restart of the host cut off the start of attention item #${held.number}. Check the team leads: it may run or not. The host does not start it again.`);
			const item = await findAttention(host.harness, held.actionHash);
			const closing: Closing = { reason: "withdrawn", by: "host", closedAt: now(), answer: "A restart of the host cut off the start. The team lead may run or not." };
			await host.harness.commit(async (tx) => {
				await tx.retireDoc(HeldStarts, held.actionHash);
				await closeItemIn(tx, held.actionHash, item, closing);
			}, BACKGROUND_CONTEXT);
		}
		cursor = page.next;
	} while (cursor !== undefined);
}
