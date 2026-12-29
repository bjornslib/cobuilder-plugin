import { readFileSync } from "node:fs";
import type { Harness } from "@earendil-works/pi-durable";
import type { ProcessPort } from "../../../core/host_ports.ts";
import type { ReadingResult } from "../../../core/cards_generation/reading.ts";
import type { SessionReader } from "../coding_harness/coding_harness.ts";
import { exportOf } from "./host_modules.ts";
import { childReading, type ChildReading, type TeamLeadRoute, type TranscriptRef } from "./stop_delivery_modules.ts";

/** The pinned contract of steer_gate/steer_gate.ts. */
export type Verdict = "ALLOW" | "ASK" | "DENY";

/** A steer that the orchestrator asks for (openrig-borrowings slice 2). The host works out whether `text` is a proposed continue step. */
export type SteerCall = { childId: string; text: string };

/** What the gate knows: the ids of the known team leads, and the newest ChildReading of each. A team lead can be known with no Reading yet. */
export type OrchestratorState = { teamLeads: string[]; newestReadings: Record<string, ChildReading> };

export type GateDecision = { verdict: Verdict; ruleId: string; actionHash: string; readingHash: string };
export type SteerGate = (call: SteerCall, state: OrchestratorState) => GateDecision;

/** The pinned contract of steer_delivery/steer_team_lead_tool.ts. */
export type SteerOutcome = "sent" | "blocked" | "duplicate";
export type SteerDeps = {
	/** The state of the orchestrator, read now, for the gate. */
	state(): OrchestratorState;
	/** The route of the team lead. The tool calls only `steer`. */
	route: Pick<TeamLeadRoute, "steer">;
	/** The Durable harness of the host. The tool writes the authorization record into its store. */
	harness: Harness;
	/** Reads the session file on the machine of the team lead. */
	ports: ProcessPort;
	/** The clock, in milliseconds. It gives `at` and `sentAt` of the record. */
	now(): number;
	/** The id of this steer, from the id of its tool call. A rerun of one call has the same id. The line of the host above the text holds it. */
	steerId: string;
	/** Where the session file of the team lead sits. It is known with no Reading. */
	transcriptRef(childId: string): TranscriptRef | undefined;
	/** The gate that decides the steer. Omitted: `steerGate`. */
	gate?: SteerGate;
	/** Called once with the decision when the gate says ASK or DENY. Epic E6 opens the attention item here. */
	onBlocked?(decision: GateDecision, childId: string): void | Promise<void>;
};
export type SteerTeamLead = (call: SteerCall, deps: SteerDeps) => Promise<SteerOutcome>;

/** The pinned contract of steer_delivery/steer_sent_once.ts: true when a user message of the session file holds the id of the steer. */
export type SteerWasSent = (ports: ProcessPort, ref: TranscriptRef, steerId: string, session: SessionReader) => Promise<boolean>;

export const loadSteerGate = () => exportOf<SteerGate>("../steer_gate/steer_gate.ts", "steerGate");

type PolicyFile = { version: 1; rules: { id: string; verdict: string }[] };
const POLICY_FILE = new URL("../../../core/policy_execution/priority-policy.json", import.meta.url);

/**
 * The steer gate under priority-policy.json with the rule orchestrator-reply set to ASK, or taken out (`"absent"`, a reply then has no match):
 * the engineer turned the rule off (ADR-0054). A scene that needs a blocked reply of the orchestrator uses it, so the ASK path stays covered.
 */
export async function loadReplyAskGate(replyRule: "ASK" | "absent" = "ASK"): Promise<SteerGate> {
	const steerGate = (await loadSteerGate()) as (call: SteerCall, state: OrchestratorState, policy: unknown) => GateDecision;
	const policyFromFile = await exportOf<(file: PolicyFile) => unknown>("../../../core/policy_execution/priority_policy.ts", "policyFromFile");
	const file = JSON.parse(readFileSync(POLICY_FILE, "utf8")) as PolicyFile;
	const others = file.rules.filter((rule) => rule.id !== "orchestrator-reply");
	const reply = file.rules.filter((rule) => rule.id === "orchestrator-reply").map((rule) => ({ ...rule, verdict: "ASK" }));
	const policy = policyFromFile({ ...file, rules: replyRule === "absent" ? others : [...others, ...reply] });
	return (call, state) => steerGate(call, state, policy);
}

export const loadSteerTeamLead = () => exportOf<SteerTeamLead>("../steer_delivery/steer_team_lead_tool.ts", "steerTeamLead");
export const loadSteerWasSent = () => exportOf<SteerWasSent>("../steer_delivery/steer_sent_once.ts", "steerWasSent");

export const CHILD_ID = "team-lead-7";
export const NEWEST_HASH = "hash-newest";
export const CONTINUE_TEXT = "Run the tests again.";
export const REPLY_TEXT = "Use the session store for the marks.";
/** The session file of `childReading()`, and the leaf of its stop. */
export const TEAM_LEAD_FILE = "/tmp/priority-dev/team-lead-7.jsonl";
export const STOP_LEAF = "m4";

/**
 * The newest Reading of a team lead that a steer may follow: `score_holds` true, no `needs_human`, no abstain, a `reply` step (index 0) and a `continue` step (index 1).
 * `result` patches the result of the Reading, and `overrides` patches the ChildReading.
 */
export function steerableReading(result: Partial<ReadingResult> = {}, overrides: Partial<ChildReading> = {}): ChildReading {
	const base = childReading({ readingHash: NEWEST_HASH, leafId: STOP_LEAF, ...overrides });
	return {
		...base,
		reading: {
			...base.reading,
			// Epic E5: evaluate allows only with score_holds true, so a steerable Reading holds unless the test says otherwise.
			score_holds: overrides.reading === undefined ? true : overrides.reading.score_holds,
			result: {
				status: "done",
				needs_human: false,
				priority: "P2",
				steps: [
					{ kind: "reply", text: REPLY_TEXT },
					{ kind: "continue", text: CONTINUE_TEXT },
				],
				abstain: null,
				...result,
			},
		},
	};
}

/** A state with the given team leads known, and the given readings as their newest ones. */
export function stateOf(readings: ChildReading[], extraTeamLeads: string[] = []): OrchestratorState {
	return {
		teamLeads: [...readings.map((reading) => reading.childId), ...extraTeamLeads],
		newestReadings: Object.fromEntries(readings.map((reading) => [reading.childId, reading])),
	};
}

/** The one unpressed steer that the gate allows: the `continue` step of `steerableReading()`, sent unchanged. */
export function continueCall(overrides: Partial<SteerCall> = {}): SteerCall {
	return { childId: CHILD_ID, text: CONTINUE_TEXT, ...overrides };
}

export const transcriptRefOf = (): TranscriptRef => ({ route: "R2a", sessionFile: TEAM_LEAD_FILE });

const stamp = "2026-12-12T09:00:09.000Z";
const entry = (value: object) => JSON.stringify(value);

/** One `message` line of a Pi session file, as Pi writes it. `content` is a string or an array of blocks. */
export function messageLine(id: string, parentId: string | null, role: "user" | "assistant", content: unknown): string {
	return entry({ type: "message", id, parentId, timestamp: stamp, message: { role, content } });
}

/** One `toolResult` line of a Pi session file. */
export function toolResultLine(id: string, parentId: string, text: string): string {
	return entry({
		type: "message",
		id,
		parentId,
		timestamp: stamp,
		message: { role: "toolResult", toolCallId: "call-9", toolName: "bash", content: [{ type: "text", text }], isError: false },
	});
}

const header = entry({ type: "session", version: 3, id: "sess-1", timestamp: "2026-12-12T09:00:00.000Z", cwd: "/work/app" });
const first = messageLine("m1", null, "user", "Fix the reader queue");
const second = messageLine("m2", "m1", "assistant", [{ type: "text", text: "Working on the queue now." }]);
const third = messageLine("m3", "m2", "assistant", [{ type: "text", text: "Two tests fail." }]);
/** The leaf of the stop that the Reading names: the newest entry when the stop settled. */
const leaf = messageLine(STOP_LEAF, "m3", "assistant", [{ type: "text", text: "The reader is done. Which store keeps the marks?" }]);

/** The session file of a team lead at its stop (leaf `m4`), then the `after` lines. Each line ends with LF, as `cat` prints them. */
export function sessionTextAt(after: string[] = []): string {
	return `${[header, first, second, third, leaf, ...after].join("\n")}\n`;
}

/** A session file in which `before` holds lines that come before the leaf, as entries m1 to m3 and then the leaf. */
export function sessionTextWithEarlier(earlierUserText: string, after: string[] = []): string {
	const earlier = messageLine("m0", null, "user", earlierUserText);
	return `${[header, earlier, second, third, leaf, ...after].join("\n")}\n`;
}
