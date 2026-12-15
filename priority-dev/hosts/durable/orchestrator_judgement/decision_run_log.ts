import { DatabaseSync } from "node:sqlite";
import { ATTENTION_ITEM_KIND } from "../attention_notification/attention_item.ts";
import { PRESS_RULE_ID } from "../engineer_channels/engineer_press.ts";
import { AUTHORIZATION_RECORD_KIND, type AuthorizationRecord } from "../steer_delivery/authorization_record.ts";
import { documentValue } from "../waiting_work_report/waiting_work_report.ts";

/** How long a read waits for the host to release a write lock, in milliseconds. */
const BUSY_TIMEOUT_MS = 5_000;

/**
 * The counts of one run of the host: the stops that the orchestrator closed with a steer that it sent, the stops that went to the
 * engineer as an attention item, and the sent steers that followed a D1 step.
 */
export type DecisionRunLog = { closedByOrchestrator: number; sentToEngineer: number; followedD1: number };

function countStops(db: DatabaseSync): DecisionRunLog {
	const records = (db.prepare("SELECT id FROM documents WHERE retired_at IS NULL AND kind = ? ORDER BY id").all(AUTHORIZATION_RECORD_KIND) as { id: number }[])
		.map(({ id }) => documentValue(db, id) as AuthorizationRecord)
		.filter((record) => record.sentAt !== null);
	const attention = db.prepare("SELECT COUNT(*) AS opened FROM documents WHERE kind = ?").get(ATTENTION_ITEM_KIND) as { opened: number };
	return {
		closedByOrchestrator: records.filter((record) => record.ruleId !== PRESS_RULE_ID).length,
		sentToEngineer: attention.opened,
		followedD1: records.filter((record) => record.followsD1).length,
	};
}

/**
 * Count the stops of a Durable store. An attention item counts open or closed, as a press closes it after it went to the engineer.
 * The store opens read-only with a busy timeout, and all reads run in one transaction, as the waiting-work report reads it.
 */
export function runLog(storeFile: string): DecisionRunLog {
	const db = new DatabaseSync(storeFile, { readOnly: true });
	try {
		db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
		db.exec("BEGIN");
		try {
			return countStops(db);
		} finally {
			db.exec("COMMIT");
		}
	} finally {
		db.close();
	}
}
