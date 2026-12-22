import type { TeamLeadBoard } from "../team_lead_board/team_lead_board_contract.ts";

/** Which way a team lead reaches the host: R1 (a Durable conversation), R2a (`pi --mode rpc` that the host starts), R2b (a free-standing Pi session with the Pi package). */
export type Route = "R1" | "R2a" | "R2b";

/** Where the transcript of one team lead sits. An R2a ref names the machine and the session file. */
export type TranscriptRef = { route: Route; machine?: string; sessionFile?: string; conversationId?: string };

/** What the host keeps of one team lead, so that a later host run can take it again. */
export type TeamLeadRecord = { childId: string; task: string; sessionFile: string; secrets: string[]; writable: string[]; startedAt: number };

/** The port through which the host reaches the team leads. A route starts a team lead, tells the host of each stop, and sends a steer. */
export type TeamLeadRoute = {
	/** `secrets`: the vault names that the team lead starts with. Omitted: the names of `secret:NAME` in the task. */
	/** The result may name the `secrets` and the `writable` folders that the team lead started with, for its record. */
	start(task: string, options?: { secrets?: string[] }): Promise<{ childId: string; sessionFile: string; secrets?: string[]; writable?: string[] }>;
	onStop(handler: (stop: { childId: string; leafId: string }) => Promise<void>): void;
	steer(childId: string, text: string): Promise<"queued" | "refused">;
	restart(childId: string): Promise<void>;
	/** Take a stored team lead with no process: a steer is refused until `restart`. */
	adopt?(record: TeamLeadRecord): Promise<void>;
	/** True while the process of the team lead lives. A route with no answer restarts each time. */
	running?(childId: string): boolean;
	/** The host gives the route the board of the team leads. A route with no board answers each board dialog with `ok: false`. */
	onBoard?(board: TeamLeadBoard): void;
};
