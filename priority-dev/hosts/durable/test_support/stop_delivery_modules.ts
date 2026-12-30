import type { Writable } from "node:stream";
import type { RemoteExecutionEnv } from "@earendil-works/pi-env";
import type { Harness } from "@earendil-works/pi-durable";
import type { ProcessPort } from "../../../core/host_ports.ts";
import type { Reading } from "../../../core/cards_generation/reading.ts";
import { exportOf } from "./host_modules.ts";
import type { CodingHarnessAdapter } from "../coding_harness/coding_harness.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";

export type Route = "R1" | "R2a" | "R2b";
export type TranscriptRef = { route: Route; machine?: string; sessionFile?: string; conversationId?: string };
export type ChildReading = {
	type: "child.reading";
	childId: string;
	sessionId: string;
	leafId: string;
	reading: Reading;
	readingHash: string;
	lastResponse: string;
	transcriptRef: TranscriptRef;
};

/** The pinned contract of stop_delivery/child_reading.ts. The third argument is the id of the team lead. The session id and the leaf id come from `priority read`. */
export type ReadStop = (ports: ProcessPort, ref: TranscriptRef, childId: string) => Promise<ChildReading>;
export type ChildReadingRequestId = (r: ChildReading) => string;
export type QuoteTeamLeadData = (r: ChildReading) => string;

/** The pinned contract of stop_delivery/rpc_team_lead_route.ts. */
export type TeamLeadRoute = {
	start(task: string): Promise<{ childId: string; sessionFile: string }>;
	onStop(handler: (stop: { childId: string; leafId: string }) => Promise<void>): void;
	/** The route calls it only when the current process of a team lead ends by itself (slice 22). */
	onExit?(handler: (exit: { childId: string }) => void | Promise<void>): void;
	onUnreadStop?(handler: (stop: { childId: string; cause: string }) => Promise<void>): void;
	steer(childId: string, text: string): Promise<"queued" | "refused">;
	restart(childId: string): Promise<void>;
	/** True while the process of the team lead lives. */
	running?(childId: string): boolean;
};
export type RpcTeamLeadRouteOptions = {
	/** The coding harness of the team lead: its program, its flags, and its session files. */
	codingHarness: CodingHarnessAdapter;
	/** The second machine. The route starts `pi --mode rpc` on it through pi-env `openProcess`. */
	env: RemoteExecutionEnv;
	/** The folder on the second machine for the session files. Each session file sits directly in it and ends in `.jsonl`. */
	sessionDir: string;
	/** The id of the newest entry of a session file, read when `agent_settled` arrives. */
	leafId(sessionFile: string): Promise<string>;
	/** Called with the error when the stop handler or `leafId` fails for a stop, and with the id of the team lead. The next stop still runs. */
	onError?(error: unknown, childId: string): void;
};
/** The route with the Pi harness: a caller names no harness. */
export type CreateRpcTeamLeadRoute = (options: Omit<RpcTeamLeadRouteOptions, "codingHarness">) => TeamLeadRoute;

/** The pinned contract of transcript_lookup/session_transcript_tool.ts. Lines are numbered from 1, and `from` and `to` are inclusive. */
export type SessionTranscript = (
	ports: ProcessPort,
	ref: TranscriptRef,
	options?: { from?: number; to?: number; search?: string; maxBytes?: number },
) => Promise<{ lines: string[]; truncated: boolean }>;

export type QuoteTranscriptLines = (childId: string, lines: string[]) => string;
export type NewestLeafId = (ports: ProcessPort, file: string) => Promise<string>;
export type TeamLeadStopHandler = (deps: {
	harness: Harness;
	orchestratorId: string;
	ports: ProcessPort;
	refOf(childId: string): TranscriptRef | undefined;
}) => (stop: { childId: string; leafId: string }) => Promise<void>;

export type { Writable };

export const loadReadStop = () => exportOf<ReadStop>("../stop_delivery/child_reading.ts", "readStop");
export const loadChildReadingRequestId = () => exportOf<ChildReadingRequestId>("../stop_delivery/child_reading.ts", "childReadingRequestId");
export const loadQuoteTeamLeadData = () => exportOf<QuoteTeamLeadData>("../stop_delivery/team_lead_data_quote.ts", "quoteTeamLeadData");
export const loadCreateRpcTeamLeadRoute = async (): Promise<CreateRpcTeamLeadRoute> => {
	const create = await exportOf<(options: RpcTeamLeadRouteOptions) => TeamLeadRoute>("../stop_delivery/rpc_team_lead_route.ts", "createRpcTeamLeadRoute");
	return (o) => create({ codingHarness: piHarness, ...o });
};
export const loadSessionTranscript = () => exportOf<SessionTranscript>("../transcript_lookup/session_transcript_tool.ts", "sessionTranscript");

/** A ChildReading for the quote tests. A test overrides the fields it cares about. */
export function childReading(overrides: Partial<ChildReading> = {}): ChildReading {
	return {
		type: "child.reading",
		childId: "team-lead-7",
		sessionId: "sess-1",
		leafId: "m4",
		reading: {
			n: 1,
			sessionId: "sess-1",
			at: "2026-12-12T09:00:05.000Z",
			repo: "/work/app",
			program: "",
			brief: "digest-current",
			state: "done",
			result: {
				status: "waiting_answer",
				needs_human: true,
				priority: "P1",
				steps: [{ kind: "reply", text: "Use the session store for the marks." }],
				abstain: null,
			},
			ms: 4200,
			host: "pi",
			dialect: "pi",
			score_holds: false,
		},
		readingHash: "hash-abc123",
		lastResponse: "The reader is done. Which store keeps the marks?",
		transcriptRef: { route: "R2a", machine: "lightning", sessionFile: "/tmp/priority-dev/team-lead-7.jsonl" },
		...overrides,
	};
}
export const loadQuoteTranscriptLines = () => exportOf<QuoteTranscriptLines>("../stop_delivery/team_lead_data_quote.ts", "quoteTranscriptLines");
export const loadNewestLeafId = () => exportOf<NewestLeafId>("../stop_delivery/child_reading.ts", "newestLeafId");
export const loadTeamLeadStopHandler = () => exportOf<TeamLeadStopHandler>("../conversation_host/orchestrator_host.ts", "teamLeadStopHandler");
