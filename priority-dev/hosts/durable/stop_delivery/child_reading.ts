import { createHash } from "node:crypto";
import type { Reading } from "../../../core/cards_generation/reading.ts";
import type { ProcessPort } from "../../../core/host_ports.ts";
import type { SessionReader } from "../coding_harness/coding_harness.ts";
import type { TranscriptRef } from "./team_lead_route.ts";

/** One stop of a team lead as the orchestrator receives it: the Reading, the full last response, and where the transcript sits. */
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

const CAT_TIMEOUT_MS = 60_000;

/** The JSON that `priority read` prints. The host needs these fields of it. */
type Printed = {
	session_id: string;
	leaf_id: string;
	brief: Reading["brief"];
	status: string | null;
	needs_human: boolean | null;
	priority: string | null;
	steps: Record<string, unknown>[];
	abstain: { reason: string; detail?: string } | null;
	digest?: Reading["digest"];
	digest_abstain?: Reading["digestAbstain"];
	stop_kind?: Reading["stop_kind"];
	host?: Reading["host"];
	dialect?: Reading["dialect"];
	score_holds?: boolean;
};

function failure(what: string, run: { exitCode: number; stdout: string; stderr: string }): Error {
	const last = (run.stderr || run.stdout).trim().split("\n").pop() ?? "";
	return new Error(`${what} exited with ${run.exitCode}: ${last}`);
}

function sessionFileOf(ref: TranscriptRef): string {
	if (ref.sessionFile === undefined) throw new Error("The transcript ref names no session file");
	return ref.sessionFile;
}

async function priorityRead(ports: ProcessPort, file: string, logDir: string | undefined): Promise<Printed> {
	// No time limit: a reading of a long run takes as long as it takes, and no stop waits for it.
	const run = await ports.run(["priority", "read", file, ...(logDir === undefined ? [] : ["--log-dir", logDir])], { cwd: "." });
	if (run.exitCode !== 0) throw failure("priority read", run);
	let printed: Printed;
	try {
		printed = JSON.parse(run.stdout) as Printed;
	} catch {
		throw new Error(`priority read printed no JSON: ${run.stdout.slice(0, 200)}`);
	}
	if (typeof printed.session_id !== "string" || typeof printed.leaf_id !== "string") throw new Error("priority read named no session id or leaf id");
	return printed;
}

/** The text of a session file. */
export async function sessionText(ports: ProcessPort, file: string): Promise<string> {
	const run = await ports.run(["cat", file], { cwd: ".", timeoutMs: CAT_TIMEOUT_MS });
	if (run.exitCode !== 0) throw failure("cat", run);
	return run.stdout;
}

/** The id of the newest entry of the session file, as the session reader reads it. A file with no entry with an id is an error. */
export async function newestLeafId(ports: ProcessPort, file: string, session: SessionReader): Promise<string> {
	const id = session.newestLeafId(await sessionText(ports, file));
	if (id === undefined) throw new Error(`The session file ${file} holds no entry with an id`);
	return id;
}

/** Why a Reading holds no judgement, when `priority read` abstained. It then exits 0, as when its model call fails. */
export function noJudgement({ result }: Reading): string | undefined {
	const abstain = result?.abstain;
	return abstain ? `priority read gave no judgement: ${[abstain.reason, abstain.detail].filter(Boolean).join(": ")}` : undefined;
}

const hashOf = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

/**
 * Read one stop of a team lead on route R2a: run `priority read` on its session file, and take the last response from the same file.
 * `atStop` is the text of that file when the caller already reads it, so the last response is the one of the stop, however long the reading takes.
 * `logDir` holds the rolling digest of the lead, so the reading sees it.
 */
export async function readStop(ports: ProcessPort, ref: TranscriptRef, childId: string, session: SessionReader, { atStop, logDir }: { atStop?: Promise<string>; logDir?: string } = {}): Promise<ChildReading> {
	const file = sessionFileOf(ref);
	const started = Date.now();
	const printed = await priorityRead(ports, file, logDir);
	const lastResponse = session.lastResponse(await (atStop ?? sessionText(ports, file)));
	const result = { status: printed.status, needs_human: printed.needs_human, priority: printed.priority, steps: printed.steps, abstain: printed.abstain };
	const digest = printed.digest ? { digest: printed.digest } : printed.digest_abstain ? { digestAbstain: printed.digest_abstain } : {};
	const reading: Reading = {
		n: 1,
		sessionId: printed.session_id,
		at: new Date().toISOString(),
		repo: "",
		program: "",
		brief: printed.brief,
		state: "done",
		result,
		...digest,
		ms: Date.now() - started,
		stop_kind: printed.stop_kind,
		host: printed.host,
		dialect: printed.dialect,
		score_holds: printed.score_holds,
	};
	// The hash names what the Reading says, so it leaves out the time of the read.
	const readingHash = hashOf({ sessionId: printed.session_id, leafId: printed.leaf_id, brief: printed.brief, result, ...digest });
	return { type: "child.reading", childId, sessionId: printed.session_id, leafId: printed.leaf_id, reading, readingHash, lastResponse, transcriptRef: ref };
}

/** Durable keeps the first input of a request id. One session and leaf give one request id, so a repeat of the stop admits nothing. */
export function childReadingRequestId(r: ChildReading): string {
	return `child.reading:${r.sessionId}:${r.leafId}`;
}
