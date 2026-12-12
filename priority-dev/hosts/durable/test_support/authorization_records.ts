import { DatabaseSync } from "node:sqlite";
import { apply } from "@earendil-works/chord/delta";
import { AUTHORIZATION_RECORD_KIND, type AuthorizationRecordValue } from "./waiting_work_documents.ts";

type Revision = { kind: string; content: string };

/**
 * Every live authorization record of a Durable store, sent or pending, read straight from the SQLite file with no write.
 * The waiting-work report lists only the pending ones. A test uses this to see a record after its `sentAt` is set.
 */
export function authorizationRecordsOf(storeFile: string): AuthorizationRecordValue[] {
	const db = new DatabaseSync(storeFile, { readOnly: true });
	try {
		const documents = db
			.prepare("SELECT id FROM documents WHERE retired_at IS NULL AND kind = ? ORDER BY id")
			.all(AUTHORIZATION_RECORD_KIND) as { id: number }[];
		return documents.map(({ id }) => {
			const base = db
				.prepare("SELECT seq, content FROM document_revisions WHERE document_id = ? AND kind = 'base' ORDER BY seq DESC LIMIT 1")
				.get(id) as { seq: number; content: string };
			let value: unknown = JSON.parse(base.content);
			const tail = db.prepare("SELECT kind, content FROM document_revisions WHERE document_id = ? AND seq > ? ORDER BY seq").all(id, base.seq) as Revision[];
			for (const revision of tail) value = apply(value as never, JSON.parse(revision.content) as never);
			return value as AuthorizationRecordValue;
		});
	} finally {
		db.close();
	}
}
