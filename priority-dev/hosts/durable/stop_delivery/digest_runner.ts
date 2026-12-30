// The rolling digest of a team lead runs while the lead works and at each stop, one run at a time for each lead. The run itself is
// `priority advance` on the machine of the team leads. Its folder sits under `<jobsRoot>/.host`, which no sandbox mounts, and so does the
// copy of the session file that the run reads.
import { posix } from "node:path";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { copyForReader } from "./session_read.ts";
import type { TeamLeadRoute, TranscriptRef } from "./team_lead_route.ts";

/** The new characters of a session file that start a run while its lead works. It sets how often a run starts, and limits nothing. */
export const DIGEST_STEP_CHARS = 40_000;
const LOOK_MS = 60_000;
const WC_TIMEOUT_MS = 60_000;
/**
 * One part that fails takes about 6 minutes: three model calls of at most 120 seconds, and the pauses. An hour holds ten such parts, and a backlog of
 * millions of characters at the usual speed. The run saves its state after each part, so the next run goes on from where a run that was cut ended.
 * The reading of a stop waits for the run, so a hung run must end.
 */
const ADVANCE_TIMEOUT_MS = 60 * 60_000;

type DigestDeps = { length(file: string): Promise<number>; advance(file: string): Promise<void> };
/** `read`: the length of the file at the start of the last run. `stopped`: a stop came while a run works. */
type Lead = { read: number; working?: Promise<void>; stopped: boolean };

export function digestRunner({ length, advance }: DigestDeps) {
	const leads = new Map<string, Lead>();
	const run = async (childId: string, lead: Lead, file: string, atStop: boolean) => {
		let due = atStop;
		do {
			lead.stopped = false;
			try {
				const size = await length(file);
				if (due || size - lead.read >= DIGEST_STEP_CHARS) {
					lead.read = size;
					await advance(file);
				}
			} catch (error) {
				console.error(`The digest of team lead ${childId} failed: ${error instanceof Error ? error.message : String(error)}`);
			}
			due = true;
		} while (lead.stopped);
		lead.working = undefined;
	};
	const look = (childId: string, file: string, atStop: boolean): Promise<void> => {
		let lead = leads.get(childId);
		if (lead === undefined) leads.set(childId, (lead = { read: 0, stopped: false }));
		if (lead.working !== undefined) {
			lead.stopped ||= atStop;
			return lead.working;
		}
		lead.working = run(childId, lead, file, atStop);
		return lead.working;
	};
	return {
		/** A run starts when the file holds DIGEST_STEP_CHARS more than at the start of the last one. */
		grown: (childId: string, file: string) => look(childId, file, false),
		/** A run starts at each stop. During a run, the stop gets one more run after it. */
		stopped: (childId: string, file: string) => look(childId, file, true),
	};
}

export type HostDigestOptions = {
	ports: ProcessPort;
	route: TeamLeadRoute;
	/** The jobs folder on the machine of the team leads. Omitted: no lead has a digest. */
	jobsRoot?: string;
	/** Runs `run` each `ms` and returns the cancel. Omitted: an interval that does not keep the process alive. */
	every?(ms: number, run: () => Promise<void>): () => void;
	/** The team leads and their session files. */
	refs: ReadonlyMap<string, TranscriptRef>;
	redact(text: string): string;
};

const interval = (ms: number, run: () => Promise<void>) => {
	const timer = setInterval(run, ms);
	timer.unref();
	return () => clearInterval(timer);
};

/** The digests of the team leads of one host: a run at each stop, and a look at each working lead once a minute. */
export function hostDigests({ ports, route, jobsRoot, every = interval, refs, redact }: HostDigestOptions) {
	const underHost = (...parts: string[]) => (jobsRoot === undefined ? undefined : posix.join(jobsRoot, ".host", ...parts));
	const folder = (childId: string) => underHost("digests", childId);
	const copyFolder = (childId: string) => underHost(childId);
	const succeed = async (argv: string[], timeoutMs?: number) => {
		const ran = await ports.run(argv, { cwd: ".", ...(timeoutMs === undefined ? {} : { timeoutMs }) });
		if (ran.exitCode !== 0) throw new Error(redact(`${argv.slice(0, 2).join(" ")} exited with ${ran.exitCode}: ${ran.stderr.trim()}`));
		return ran.stdout;
	};
	// One runner for each lead, because a run needs the folder of its lead.
	const runners = new Map<string, ReturnType<typeof digestRunner>>();
	const runnerOf = (childId: string, logDir: string) => {
		let runner = runners.get(childId);
		if (runner === undefined) {
			// `length` makes the copy, and the run that follows it reads that copy.
			let copy = "";
			runner = digestRunner({
				length: async (file) => {
					copy = await copyForReader(ports, file, copyFolder(childId)!);
					return Number.parseInt(await succeed(["wc", "-m", copy], WC_TIMEOUT_MS), 10);
				},
				advance: async () => void (await succeed(["priority", "advance", copy, "--log-dir", logDir], ADVANCE_TIMEOUT_MS)),
			});
			runners.set(childId, runner);
		}
		return runner;
	};
	const look = async (childId: string, kind: "grown" | "stopped") => {
		const file = refs.get(childId)?.sessionFile;
		const logDir = folder(childId);
		if (file !== undefined && logDir !== undefined) await runnerOf(childId, logDir)[kind](childId, file);
	};
	const close =
		jobsRoot === undefined
			? () => {}
			: every(LOOK_MS, async () => {
					await Promise.all([...refs.keys()].filter((childId) => route.turnRunning?.(childId) === true).map((childId) => look(childId, "grown")));
				});
	// `stopped` settles when the run that holds the text of the stop has ended, also when it failed. It never rejects.
	return { folder, copyFolder, stopped: (childId: string) => look(childId, "stopped"), close };
}
