import type { CheckOutcome, CheckResult } from "../done_check/done_check.ts";
import type { AccessMode, WorkspaceMode } from "../goal_delivery/launch_spec.ts";
import type { TeamLeadBoard } from "../team_lead_board/team_lead_board_contract.ts";

/** Which way a team lead reaches the host: R1 (a Durable conversation), R2a (a coding harness in rpc mode that the host starts), R2b (a free-standing coding harness session with its package). */
export type Route = "R1" | "R2a" | "R2b";

/** Where the transcript of one team lead sits. An R2a ref names the machine and the session file. */
export type TranscriptRef = { route: Route; machine?: string; sessionFile?: string; conversationId?: string };

/**
 * What the host keeps of one team lead, so that a later host run can take it again.
 * `grantRule` marks a record that was saved under the grant rule. `writable` is only in an older record of a repo job: its mirror.
 * `noRestart` says why the team lead never starts again.
 * `check` is the command of the engineer's `Check:` line, `baseCommit` the commit of the base clone that the check reads, and `checkResult` the
 * newest check of the job. `silentReported`: its newest stop gave its silent stop item already.
 */
export type TeamLeadRecord = { childId: string; task: string; sessionFile: string; secrets: string[]; writable?: string[]; startedAt: number; stoppedAt?: number; orchestratorId?: string; name?: string; role?: string; models?: string[]; workspace?: WorkspaceMode; sharedWith?: string; access?: AccessMode; workFolder?: string; model?: string; subAgentModel?: string; grantRule?: 1; noRestart?: string; goal?: string; goalId?: string; check?: string; baseCommit?: string; checkResult?: CheckResult; silentReported?: boolean };

/** What a route names of a team lead that it started: with the `secrets` and the chosen `model` and `subAgentModel`, when it knows them, for the record. */
export type StartedProcess = { childId: string; sessionFile: string; orchestratorId?: string; secrets?: string[]; model?: string; subAgentModel?: string; baseCommit?: string; workFolder?: string };

/** `restart` of a team lead that never starts again. Its message is the `noRestart` text of the record. */
export class NoRestartError extends Error {}

/** What the process of a team lead does now. `since` is the time of the newest change, and `text` the newest text of its run. */
export type LeadActivity = { live: boolean; busy: boolean; since?: number; text?: string };

/** The context and cost figures of a team lead. Null: the harness names none. */
export type LeadStats = { percent: number | null; window: number | null; cost: number | null };

/** The port through which the host reaches the team leads. A route starts a team lead, tells the host of each stop, and sends a steer. */
export type TeamLeadRoute = {
	/** The route makes job clones: the host has a repos root. */
	repos?: true;
	/** `secrets`: the vault names that the team lead starts with. Omitted: the names of `secret:NAME` in the task. */
	/** `note`: a line of the host that the team lead gets after its task. It is not part of the task. */
	/** `model`: the model of the config file of the host. It wins over the model and the model flags of the route, and a start on a model that no list holds starts nothing. */
	/** `subAgentModel`: the default model of the sub agents of this team lead. A start on a model that the list of the coding harness lacks starts nothing. A lead with no sandbox does not get it. */
	/** `onStarted`: the route calls it, and waits, before it sends the task, so the host can save the team lead first. */
	/** `check`: the command of a done check. The route makes the base clone of the repo for it, and a job that can have none starts nothing. */
	start(task: string, options?: { secrets?: string[]; note?: string; model?: string; subAgentModel?: string; check?: string; workspace?: WorkspaceMode; sharedWith?: string; access?: AccessMode; baseCommit?: string; workFolder?: string; onStarted?(lead: StartedProcess): Promise<void> }): Promise<StartedProcess>;
	/** Run the done check of one team lead on the machine of the team leads. A route that runs no check has none. */
	runCheck?(childId: string, command: string): Promise<CheckOutcome & { state: "met" | "not met" }>;
	onStop(handler: (stop: { childId: string; leafId: string }) => Promise<void>): void;
	/** A stop whose newest leaf the route could not read. A route that reads no leaf has none. */
	onUnreadStop?(handler: (stop: { childId: string; cause: string }) => Promise<void>): void;
	/** The end of the current process of a team lead that the host did not cause. A route with no process of its own has none. */
	onExit?(handler: (exit: { childId: string }) => void | Promise<void>): void;
	steer(childId: string, text: string): Promise<"queued" | "refused">;
	/** `model`: the lead changes to it for good. Omitted: the lead keeps its model. A model that no list holds changes nothing, and it throws. */
	restart(childId: string, model?: string): Promise<void>;
	/** End the running process of one team lead without marking it `noRestart`. A route with no process of its own has none. */
	stop?(childId: string): Promise<void>;
	/** End each team lead process, at a stop of the host. A route with no process of its own has none. */
	close?(): Promise<void>;
	/** Take a stored team lead with no process: a steer is refused until `restart`. */
	adopt?(record: TeamLeadRecord): Promise<void>;
	/** True while the process of the team lead lives. A route with no answer restarts each time. */
	running?(childId: string): boolean;
	/** True from the start of a run of the team lead until its stop or the end of its process. A route with no answer has no turn to show. */
	turnRunning?(childId: string): boolean;
	/** Undefined for a team lead that the route does not have. */
	activity?(childId: string): LeadActivity | undefined;
	/** Asks the live process for its figures. Null when it gives none. Never rejects. */
	stats?(childId: string): Promise<LeadStats | null>;
	/** The folder that the team lead works in, on its machine. The route names it, and no file of the team lead does. A route with no folders has none. */
	workFolder?(childId: string): string | undefined;
	/** The host gives the route the board of the team leads. A route with no board answers each board dialog with `ok: false`. */
	onBoard?(board: TeamLeadBoard): void;
};
