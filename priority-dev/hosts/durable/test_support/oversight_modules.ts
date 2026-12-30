import type { Models } from "@earendil-works/pi-ai/models";
import type { ConversationId, Harness } from "@earendil-works/pi-durable";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { exportOf } from "./host_modules.ts";
import { READ_OUTPUT } from "./process_port.ts";
import type { Notifier } from "./attention_modules.ts";
import type { TeamLeadRoute } from "./stop_delivery_modules.ts";
import { steerTextOf } from "./steer_message.ts";
import { CHILD_ID, CONTINUE_TEXT, REPLY_TEXT, TEAM_LEAD_FILE } from "./steer_gate_modules.ts";
import { context } from "./transcript_reader.ts";

/**
 * The pinned contract of team_lead_oversight/oversight_host.ts (slice 10). It is the host that composes the pieces of slices 1 to 12 for route R2a:
 * the Durable host of slice 1 with one orchestrator, the team-lead route, the stop handler, and the two orchestrator tools.
 *
 * `route` starts the team leads and reports each stop. The host gives its stop handler to `route.onStop` before it returns, and a stop
 * reads the session file through `ports`, admits one quoted child reading to the orchestrator, and keeps that Reading as the newest of its team lead.
 * The orchestrator has these two Durable tools:
 *   - `session_transcript` { childId, from?, to?, search?, maxBytes? }: read-only, the result is the quoted lines (`quoteTranscriptLines`).
 *   - `steer_team_lead` { childId, text }, where `childId` takes the name of the lead too: the steer gate runs before the send, and the tool result names the
 *     outcome of `steerTeamLead` (sent, blocked, or duplicate). An ASK or DENY opens one attention item and sends it through `notifier`.
 */
export type OversightHostOptions = {
	storeFile: string;
	model: string;
	models?: Models;
	route: TeamLeadRoute;
	ports: ProcessPort;
	notifier: Notifier;
	now?(): number;
};

export type OversightHost = {
	harness: Harness;
	orchestratorId: string;
	/** Start a team lead through the route. The host knows the team lead from then on: the steer gate lists it as a known team lead. */
	startTeamLead(task: string): Promise<{ childId: string; sessionFile: string }>;
};

export type StartOversightHost = (options: OversightHostOptions) => Promise<OversightHost>;

export const loadStartOversightHost = () => exportOf<StartOversightHost>("../team_lead_oversight/oversight_host.ts", "startOversightHost");

/** The route of the fake machine: one team lead, `team-lead-7`, with the session file `TEAM_LEAD_FILE`. `steered` holds each text without the line of the host. `stop` plays an `agent_settled` of that team lead. */
export function fakeRoute() {
	const activities = new Map<string, { live: boolean; busy: boolean; since?: number; text?: string }>();
	const statsByLead = new Map<string, { percent: number | null; window: number | null; cost: number | null } | null>();
	const statsAsked: string[] = [];
	let unread: Parameters<NonNullable<TeamLeadRoute["onUnreadStop"]>>[0] | undefined;
	const started: string[] = [];
	/** The options of each start, without its callbacks: the models that the host chose among them. */
	const startOptions: { model?: string; subAgentModel?: string }[] = [];
	const steered: { childId: string; text: string; pendingAtSend?: object[] }[] = [];
	let handler: Parameters<TeamLeadRoute["onStop"]>[0] | undefined;
	let exitHandler: Parameters<NonNullable<TeamLeadRoute["onExit"]>>[0] | undefined;
	let beforeSteer: ((childId: string, text: string) => object[]) | undefined;
	const route: TeamLeadRoute = {
		async start(task, options) {
			started.push(task);
			const { model, subAgentModel } = (options ?? {}) as { model?: string; subAgentModel?: string };
			startOptions.push({ ...(model === undefined ? {} : { model }), ...(subAgentModel === undefined ? {} : { subAgentModel }) });
			return { childId: CHILD_ID, sessionFile: TEAM_LEAD_FILE };
		},
		onStop(next) {
			handler = next;
		},
		onExit(next) {
			exitHandler = next;
		},
		async steer(childId, text) {
			steered.push({ childId, text: steerTextOf(text), ...(beforeSteer === undefined ? {} : { pendingAtSend: beforeSteer(childId, text) }) });
			return "queued";
		},
		async restart() {},
		onUnreadStop(next) {
			unread = next;
		},
	};
	Object.assign(route, {
		activity: (childId: string) => activities.get(childId),
		stats: async (childId: string) => {
			statsAsked.push(childId);
			return statsByLead.get(childId) ?? null;
		},
	});
	return {
		route,
		started,
		startOptions,
		steered,
		/** Openrig slice 26: each call of `route.stats`. */
		statsAsked,
		/** What `route.activity` answers for a team lead from now on. With none, the route knows nothing. */
		says(childId: string, activity: { live: boolean; busy: boolean; since?: number; text?: string }) {
			activities.set(childId, activity);
		},
		/** What `route.stats` answers for a team lead from now on. */
		figures(childId: string, stats: { percent: number | null; window: number | null; cost: number | null } | null) {
			statsByLead.set(childId, stats);
		},
		/** A stop whose read failed: the route calls the unread handler of the host and waits for it. */
		async unreadStop(cause: string, childId: string = CHILD_ID): Promise<void> {
			if (unread === undefined) throw new Error("the host gave no handler to route.onUnreadStop");
			await unread({ childId, cause });
		},
		/** Run `observe` at each steer, and keep what it returns beside the steer. */
		observeSteers(observe: (childId: string, text: string) => object[]) {
			beforeSteer = observe;
		},
		/** True once the host has given its stop handler to the route. */
		get hasStopHandler() {
			return handler !== undefined;
		},
		/** The process of a team lead ended by itself. */
		async exit(childId: string = CHILD_ID): Promise<void> {
			if (exitHandler === undefined) throw new Error("the host gave no exit handler to route.onExit");
			await exitHandler({ childId });
		},
		/** The stop of a team lead: the route calls the handler of the host and waits for it. */
		async stop(leafId: string, childId: string = CHILD_ID): Promise<void> {
			if (handler === undefined) throw new Error("the host gave no stop handler to route.onStop");
			await handler({ childId, leafId });
		},
	};
}

/** What `priority read` prints for a stop that a steer may follow: a `reply` step and a `continue` step, no `needs_human`, no abstain, and `score_holds` true. */
export const STEERABLE_READ_OUTPUT = {
	...READ_OUTPUT,
	score_holds: true,
	status: "done",
	needs_human: false,
	priority: "P2",
	steps: [
		{ kind: "reply", text: REPLY_TEXT },
		{ kind: "continue", text: CONTINUE_TEXT },
	],
};

/** The text of each tool result in the transcript of one conversation, in order. */
export async function toolResultTexts(harness: Harness, conversationId: string): Promise<string[]> {
	const conversation = await harness.conversation(Number(conversationId) as ConversationId, context);
	if (conversation === undefined) throw new Error(`No conversation ${conversationId}`);
	const view = await conversation.context(context);
	return view.messages.flatMap((message) =>
		message.role === "toolResult" ? [message.content.map((block) => (block.type === "text" ? block.text : "")).join("")] : [],
	);
}
