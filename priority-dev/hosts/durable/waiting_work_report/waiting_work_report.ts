import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { apply } from "@earendil-works/chord/delta";

/** The document kinds of the later epics. Epic E4 writes the first before it sends a steer, and epic E6 writes the second. */
const AUTHORIZATION_RECORD_KIND = "priority.authorization_record";
const ATTENTION_ITEM_KIND = "priority.attention_item";
const FLEET_KIND = "howaboua.agents.fleet";
const LIVE_KIND = "pi.live";

/** How long a read waits for the host to release a write lock, in milliseconds. */
const BUSY_TIMEOUT_MS = 5_000;

export type WaitingWorkReport = {
	conversations: { id: string; role: string; busy: boolean }[];
	pendingSteers: object[];
	attention: object[];
};

type DocumentRow = { id: number; kind: string; owner_id: number };
type RevisionRow = { kind: string; content: string };
type Fleet = { agents?: Record<string, { profile?: string }> };
type Live = { run?: unknown };
type AuthorizationRecord = { sentAt: number | null };

/** The current value of a document: its newest base, with the deltas after it applied. */
export function documentValue(db: DatabaseSync, documentId: number): unknown {
	const base = db
		.prepare("SELECT seq, content FROM document_revisions WHERE document_id = ? AND kind = 'base' ORDER BY seq DESC LIMIT 1")
		.get(documentId) as { seq: number; content: string } | undefined;
	if (base === undefined) throw new Error(`Document ${documentId} has no base revision`);
	let value: unknown = JSON.parse(base.content);
	const tail = db
		.prepare("SELECT kind, content FROM document_revisions WHERE document_id = ? AND seq > ? ORDER BY seq")
		.all(documentId, base.seq) as RevisionRow[];
	for (const revision of tail) value = apply(value as never, JSON.parse(revision.content) as never);
	return value;
}

function liveDocuments(db: DatabaseSync, kinds: string[]): DocumentRow[] {
	const marks = kinds.map(() => "?").join(", ");
	return db
		.prepare(`SELECT id, kind, owner_id FROM documents WHERE retired_at IS NULL AND kind IN (${marks}) ORDER BY id`)
		.all(...kinds) as DocumentRow[];
}

function buildReport(db: DatabaseSync): WaitingWorkReport {
	const documents = liveDocuments(db, [FLEET_KIND, LIVE_KIND, AUTHORIZATION_RECORD_KIND, ATTENTION_ITEM_KIND]);
	const valuesOf = <T>(kind: string): { document: DocumentRow; value: T }[] =>
		documents.filter((document) => document.kind === kind).map((document) => ({ document, value: documentValue(db, document.id) as T }));
	const fleet = valuesOf<Fleet>(FLEET_KIND)[0]?.value;
	const busyByConversation = new Map(valuesOf<Live>(LIVE_KIND).map(({ document, value }) => [document.owner_id, value.run !== undefined]));
	const conversations = (db.prepare("SELECT id FROM conversations ORDER BY id").all() as { id: number }[]).map(({ id }) => ({
		id: String(id),
		role: fleet?.agents?.[String(id)]?.profile ?? "orchestrator",
		busy: busyByConversation.get(id) ?? false,
	}));
	const pendingSteers = valuesOf<AuthorizationRecord>(AUTHORIZATION_RECORD_KIND)
		.map(({ value }) => value)
		.filter((record) => record.sentAt === null);
	const attention = valuesOf<object>(ATTENTION_ITEM_KIND).map(({ value }) => value);
	return { conversations, pendingSteers, attention };
}

/** The live documents of the kinds, with their current values, read in one read-only transaction that never writes the store. */
export function liveValues(storeFile: string, kinds: string[]): Map<string, unknown[]> {
	const db = new DatabaseSync(storeFile, { readOnly: true });
	try {
		db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
		db.exec("BEGIN");
		try {
			return new Map(
				kinds.map((kind) => {
					const documents = db.prepare("SELECT id FROM documents WHERE retired_at IS NULL AND kind = ? ORDER BY id").all(kind) as { id: number }[];
					return [kind, documents.map(({ id }) => documentValue(db, id))];
				}),
			);
		} finally {
			db.exec("COMMIT");
		}
	} finally {
		db.close();
	}
}

/**
 * Report the conversations, the pending steers, and the attention items of a Durable store. The store opens read-only
 * with a busy timeout, and all reads run in one transaction, so a host that writes beside the report never changes the
 * file and the report never sees half of a commit. Throws on a store file that does not exist, and never creates it.
 */
export function waitingWorkReport(storeFile: string): WaitingWorkReport {
	const db = new DatabaseSync(storeFile, { readOnly: true });
	try {
		db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
		db.exec("BEGIN");
		try {
			return buildReport(db);
		} finally {
			db.exec("COMMIT");
		}
	} finally {
		db.close();
	}
}

/** The store file of a command line: `--store <file>` or one plain argument. */
function storeFileOf(args: string[]): string {
	const flagged = args.indexOf("--store");
	const file = flagged === -1 ? args[0] : args[flagged + 1];
	if (file === undefined || file.startsWith("--")) throw new Error("usage: waiting_work_report.ts <store-file> | --store <store-file>");
	return file;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
	try {
		console.log(JSON.stringify(waitingWorkReport(storeFileOf(process.argv.slice(2))), null, 2));
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exitCode = 1;
	}
}
