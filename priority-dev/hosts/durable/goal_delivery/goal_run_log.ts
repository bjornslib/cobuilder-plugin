import { DatabaseSync } from "node:sqlite";
import { PRESS_RULE_ID } from "../engineer_channels/engineer_press.ts";
import { AUTHORIZATION_RECORD_KIND, type AuthorizationRecord } from "../steer_delivery/authorization_record.ts";
import { documentValue } from "../waiting_work_report/waiting_work_report.ts";
import { TEAM_LEAD_START_KIND } from "./start_team_lead_tool.ts";

/** How long a read waits for the host to release a write lock, in milliseconds. */
const BUSY_TIMEOUT_MS = 5_000;

/** One steer that went to a team lead: the send time (ms since the epoch), the team lead, the rule that allowed it, and whether it followed a D1 step. */
export type GoalSteer = { time: number; childId: string; ruleId: string; followsD1: boolean };

/**
 * The live run log of a goal: each sent steer in send order, the presses of the engineer, his answers on the web page after the goal,
 * and the team leads that the orchestrator started with `start_team_lead`.
 */
export type GoalRunLog = { steers: GoalSteer[]; presses: number; engineerAnswers: number; teamLeads: number };

function readGoalRun(db: DatabaseSync): GoalRunLog {
	const live = (kind: string) => db.prepare("SELECT id FROM documents WHERE retired_at IS NULL AND kind = ? ORDER BY id").all(kind) as { id: number }[];
	const steers = live(AUTHORIZATION_RECORD_KIND)
		.map(({ id }) => documentValue(db, id) as AuthorizationRecord)
		.filter((record) => record.sentAt !== null)
		.map((record) => ({ time: record.sentAt as number, childId: record.childId, ruleId: record.ruleId, followsD1: record.followsD1 }))
		.sort((a, b) => a.time - b.time);
	const web = db.prepare("SELECT COUNT(DISTINCT request_id) AS inputs FROM submissions WHERE request_id LIKE 'web:%'").get() as { inputs: number };
	return {
		steers,
		presses: steers.filter((steer) => steer.ruleId === PRESS_RULE_ID).length,
		engineerAnswers: Math.max(0, web.inputs - 1),
		teamLeads: live(TEAM_LEAD_START_KIND).length,
	};
}

/**
 * Read the goal run log of a Durable store. The first web input holds the goal, so the answers count the web inputs after it.
 * The store opens read-only with a busy timeout, and all reads run in one transaction, as `runLog` reads it.
 */
export function goalRunLog(storeFile: string): GoalRunLog {
	const db = new DatabaseSync(storeFile, { readOnly: true });
	try {
		db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
		db.exec("BEGIN");
		try {
			return readGoalRun(db);
		} finally {
			db.exec("COMMIT");
		}
	} finally {
		db.close();
	}
}
